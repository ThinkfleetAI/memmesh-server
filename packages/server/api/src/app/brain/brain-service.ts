import {
    ActivepiecesError,
    apId,
    Brain,
    BRAIN_INTERFACE_V1,
    brainEntitlementCode,
    BrainPricingModel,
    BrainStatus,
    BrainType,
    CredentialMode,
    BrainVisibility,
    CatalogBrain,
    chargesMonthly,
    chargesPerCall,
    CreateBrainRequest,
    ErrorCode,
    isBrainPaid,
    isNil,
    Project,
    SeekPage,
    UpdateBrainPricingRequest,
    UpdateBrainRequest,
    validatePricing,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { memoryQuotaService } from '../chatbot/agent-memory/billing/memory-quota.service'
import { repoFactory } from '../core/db/repo-factory'
import { buildPaginator } from '../helper/pagination/build-paginator'
import { paginationHelper } from '../helper/pagination/pagination-utils'
import { brainPurchaseService } from '../marketplace/brain-purchase.service'
import { marketplaceSettingsService } from '../marketplace/marketplace-settings.service'
import { sellerAccountService } from '../marketplace/seller-account.service'
import { projectService } from '../project/project-service'
import { BrainEntity } from './brain-entity'

// Typed to the full entity schema (Brain + `project` relation) so the query
// builder matches what buildPaginator infers from BrainEntity.
export const brainRepository = repoFactory<Brain & { project: Project }>(BrainEntity)

type GetParams = { id: string, projectId: string }
type CreateParams = { projectId: string, request: CreateBrainRequest }
type UpdateParams = { id: string, projectId: string, request: UpdateBrainRequest }
type ListParams = { projectId: string, cursorRequest: string | null, limit: number }

export const brainService = (log: FastifyBaseLogger) => ({
    async create({ projectId, request }: CreateParams): Promise<Brain> {
        const existing = await brainRepository().findOneBy({ projectId, externalId: request.externalId })
        if (!isNil(existing)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `A brain with externalId "${request.externalId}" already exists in this project.` },
            })
        }
        const saved = await brainRepository().save({
            id: apId(),
            projectId,
            externalId: request.externalId,
            name: request.name,
            domain: request.domain ?? null,
            brainInterface: BRAIN_INTERFACE_V1,
            version: request.version ?? '0.0.0',
            // Archetype: knowledge (default) or live. credentialMode only
            // applies to a live brain.
            type: request.type ?? BrainType.KNOWLEDGE,
            credentialMode: request.type === BrainType.LIVE ? (request.credentialMode ?? CredentialMode.CONSUMER_BYO) : null,
            visibility: request.visibility ?? BrainVisibility.PRIVATE,
            status: BrainStatus.DRAFT,
            rightsAttested: request.rightsAttested ?? false,
            card: request.card ?? null,
            // A brain is born free; pricing is set explicitly, never by accident.
            pricingModel: BrainPricingModel.FREE,
            pricePerCallMicros: null,
            monthlyPriceCents: null,
            // null = inherit the engine's global KG-extraction default.
            kgExtractionEnabled: request.kgExtractionEnabled ?? null,
        })
        return brainService(log).getOneOrThrow({ id: saved.id, projectId })
    },

    async getOneOrThrow({ id, projectId }: GetParams): Promise<Brain> {
        const brain = await brainRepository().findOneBy({ id, projectId })
        if (isNil(brain)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'brain', entityId: id },
            })
        }
        return brain
    },

    async list({ projectId, cursorRequest, limit }: ListParams): Promise<SeekPage<Brain>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: BrainEntity,
            query: {
                limit,
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const queryBuilder = brainRepository()
            .createQueryBuilder('brain')
            .where({ projectId })
        const { data, cursor } = await paginator.paginate(queryBuilder)
        return paginationHelper.createPage(data, cursor)
    },

    async update({ id, projectId, request }: UpdateParams): Promise<Brain> {
        const existing = await brainService(log).getOneOrThrow({ id, projectId })
        if (request.status === BrainStatus.PUBLISHED) {
            assertPublishable({ ...existing, ...request })
            // A PAID brain must not go live unless its seller can actually be
            // paid. Otherwise buyers get charged for a brain whose earnings have
            // nowhere to land — money we'd be holding with no way to settle it.
            if (isBrainPaid(existing.pricingModel)) {
                const seller = await sellerAccountService(log).getByProjectId(projectId)
                if (isNil(seller) || !seller.payoutsEnabled) {
                    throw new ActivepiecesError({
                        code: ErrorCode.VALIDATION,
                        params: {
                            message: 'Connect a Stripe payout account before publishing a paid brain. Finish seller onboarding, then publish.',
                        },
                    })
                }
            }
        }
        await brainRepository().update({ id, projectId }, {
            ...(request.name !== undefined ? { name: request.name } : {}),
            ...(request.domain !== undefined ? { domain: request.domain } : {}),
            ...(request.version !== undefined ? { version: request.version } : {}),
            ...(request.visibility !== undefined ? { visibility: request.visibility } : {}),
            ...(request.status !== undefined ? { status: request.status } : {}),
            ...(request.rightsAttested !== undefined ? { rightsAttested: request.rightsAttested } : {}),
            ...(request.card !== undefined ? { card: request.card } : {}),
            // Explicitly allow null through (clear the override → inherit default).
            ...(request.kgExtractionEnabled !== undefined ? { kgExtractionEnabled: request.kgExtractionEnabled } : {}),
        })
        return brainService(log).getOneOrThrow({ id, projectId })
    },

    /**
     * Set what a brain costs (MR-14). Separate from `update` because pricing is
     * money: it has its own validation (a METERED brain with no rate would earn
     * its seller nothing), and it deserves its own audit surface.
     */
    async setPricing({ id, projectId, request }: SetPricingParams): Promise<Brain> {
        await brainService(log).getOneOrThrow({ id, projectId })
        // The floor stops a seller pricing below our inference cost — every such
        // call would owe them revenue AND cost us COGS.
        const settings = await marketplaceSettingsService.get()
        const problems = validatePricing(request, settings.minPricePerCallMicros)
        if (problems.length > 0) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `Invalid pricing: ${problems.join('; ')}.` },
            })
        }
        await brainRepository().update({ id, projectId }, {
            pricingModel: request.pricingModel,
            // Null out the price the model doesn't use, so a brain switched from
            // HYBRID to FREE can't keep charging from a stale column.
            pricePerCallMicros: chargesPerCall(request.pricingModel) ? request.pricePerCallMicros ?? null : null,
            monthlyPriceCents: chargesMonthly(request.pricingModel) ? request.monthlyPriceCents ?? null : null,
        })
        return brainService(log).getOneOrThrow({ id, projectId })
    },

    async delete({ id, projectId }: GetParams): Promise<void> {
        await brainService(log).getOneOrThrow({ id, projectId })
        await brainRepository().delete({ id, projectId })
    },

    /**
     * The public catalog (MR-13): every PUBLISHED + PUBLIC brain, across all
     * projects. This is the ONE query in the service that is deliberately not
     * project-scoped — it's the buy-side surface. UNLISTED brains are reachable
     * by id but never enumerated here, which is the whole point of UNLISTED.
     */
    async listCatalog({ cursorRequest, limit, domain, search }: ListCatalogParams): Promise<SeekPage<CatalogBrain>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: BrainEntity,
            query: {
                limit,
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const queryBuilder = brainRepository()
            .createQueryBuilder('brain')
            .where('brain.status = :status', { status: BrainStatus.PUBLISHED })
            .andWhere('brain.visibility = :visibility', { visibility: BrainVisibility.PUBLIC })
        if (!isNil(domain)) {
            queryBuilder.andWhere('brain.domain = :domain', { domain })
        }
        if (!isNil(search)) {
            queryBuilder.andWhere(
                '(LOWER(brain.name) LIKE :search OR LOWER(brain."externalId") LIKE :search)',
                { search: `%${search.toLowerCase()}%` },
            )
        }
        const { data, cursor } = await paginator.paginate(queryBuilder)
        return paginationHelper.createPage(data.map(toCatalogBrain), cursor)
    },

    /**
     * Fetch one catalog entry by id. Same PUBLISHED+PUBLIC rule as listCatalog —
     * a buyer must not be able to read a DRAFT or PRIVATE brain's card just by
     * guessing its id.
     */
    async getCatalogOneOrThrow({ brainId }: { brainId: string }): Promise<CatalogBrain> {
        const brain = await brainRepository().findOneBy({ id: brainId })
        const listed = !isNil(brain)
            && brain.status === BrainStatus.PUBLISHED
            && brain.visibility === BrainVisibility.PUBLIC
        if (!listed) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'brain', entityId: brainId },
            })
        }
        return toCatalogBrain(brain)
    },

    /**
     * Resolve a brain for CONSUMPTION over the hosted Mesh Router (MR-11/13).
     * The brain is looked up globally (not scoped to the caller's project) and
     * access is gated in two steps:
     *
     *   1. Membership (MR-11) — owner, or PUBLISHED + PUBLIC. Otherwise
     *      AUTHORIZATION, so a key entitled to brain A is rejected for brain B.
     *      (UNLISTED stays non-consumable cross-project, per MR-11.)
     *   2. Entitlement (MR-13) — a METERED brain additionally requires the
     *      buyer's plan to carry `memory.brain.<externalId>`. Free brains need
     *      only a MeshKey. The owner always reaches their own brain, paid or
     *      not — you don't buy your own memory back.
     *
     * Returns the brain plus its backing tenant (the OWNER's platform+project),
     * which is what the Router routes tools/call to — so a buyer never learns
     * the seller's project id.
     */
    async resolveForConsumption({ brainId, callerProjectId, callerPlatformId }: ResolveConsumptionParams): Promise<BrainConsumptionTarget> {
        const brain = await brainRepository().findOneBy({ id: brainId })
        if (isNil(brain)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'brain', entityId: brainId },
            })
        }
        const isOwner = brain.projectId === callerProjectId
        const isPublic = brain.status === BrainStatus.PUBLISHED && brain.visibility === BrainVisibility.PUBLIC
        if (!isOwner && !isPublic) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: { message: `Brain "${brainId}" is not accessible with this key.` },
            })
        }
        if (!isOwner && isBrainPaid(brain.pricingModel)) {
            // Two ways to be entitled to a paid brain, checked cheapest-first:
            //
            //   1. A self-serve PURCHASE (MR-14b) — an active brain_subscription.
            //      This is our own record, deliberately: it's on the hot path of
            //      every tools/call, and a Stripe or Lago outage must not lock a
            //      paying buyer out of a brain they already bought.
            //   2. A Lago entitlement `memory.brain.<slug>` — the enterprise /
            //      CSM-granted path, for buyers who never touch checkout.
            const purchased = await brainPurchaseService(log).hasActiveSubscription({
                brainId: brain.id,
                buyerProjectId: callerProjectId,
            })
            if (!purchased) {
                // Throws FEATURE_DISABLED (403) when they have neither.
                await memoryQuotaService(log).assertEntitledCode(
                    callerPlatformId,
                    brainEntitlementCode(brain.externalId),
                )
            }
        }
        const backingPlatformId = await projectService.getPlatformId(brain.projectId)
        return {
            brain,
            tenant: { platformId: backingPlatformId, projectId: brain.projectId },
        }
    },

    /**
     * The entitled set for the FEDERATION ROUTER (MR-16): every brain one MeshKey
     * may fan a `memory_search` across, in a single call. Three sources, deduped
     * by brain id (first wins):
     *
     *   owned         — brains whose projectId is the buyer's own. Free by
     *                    construction (you don't buy your own memory back), so
     *                    they're never seller-credited downstream (isOwnCall).
     *   purchased     — brains with an active brain_subscription for this buyer
     *                    (MR-14b). The paid set; these ARE seller-credited.
     *   pinned_public — ids the caller pins at connect (?brains=). Included only
     *                    if PUBLISHED + PUBLIC, mirroring resolveForConsumption's
     *                    membership rule. A pinned id that is DRAFT/PRIVATE or
     *                    otherwise not entitled is silently skipped — one bad pin
     *                    must not error the whole federated call.
     *
     * Each entry carries the brain's backing tenant (owner platform+project),
     * built exactly like resolveForConsumption, so the Router routes search to the
     * right store without a buyer ever learning the seller's project id.
     */
    async listConsumableForBuyer({ buyer, pinnedBrainIds, includeSelf = true }: ListConsumableParams): Promise<ConsumableBrain[]> {
        const result: ConsumableBrain[] = []
        const seen = new Set<string>()

        // One platformId lookup per distinct backing project, not per brain.
        const platformIdCache = new Map<string, string>()
        const resolvePlatformId = async (projectId: string): Promise<string> => {
            const cached = platformIdCache.get(projectId)
            if (!isNil(cached)) {
                return cached
            }
            const platformId = await projectService.getPlatformId(projectId)
            platformIdCache.set(projectId, platformId)
            return platformId
        }

        const include = async (brain: Brain, relation: BrainConsumptionRelation): Promise<void> => {
            if (seen.has(brain.id)) {
                return
            }
            seen.add(brain.id)
            const platformId = await resolvePlatformId(brain.projectId)
            result.push({ brain, tenant: { platformId, projectId: brain.projectId }, relation })
        }

        // 1. Owned — every brain in the buyer's own project.
        const owned = await brainRepository().findBy({ projectId: buyer.projectId })
        for (const brain of owned) {
            await include(brain, 'owned')
        }

        // 2. Purchased — resolve each active-subscription brain id.
        const purchasedIds = await brainPurchaseService(log).listActiveBrainIds({ buyerProjectId: buyer.projectId })
        for (const brainId of purchasedIds) {
            if (seen.has(brainId)) {
                continue
            }
            const brain = await brainRepository().findOneBy({ id: brainId })
            if (isNil(brain)) {
                continue
            }
            await include(brain, 'purchased')
        }

        // 0. Self — the buyer's OWN memory, always a node in the fan-out (unless the
        // caller opts out with includeSelf=false). This is what makes the Mesh Router
        // a single entry point: one memory_search reaches the user's personal memory
        // AND every entitled brain, so an LLM wires up one MCP tool, not N. Deduped
        // by tenant: if the buyer already has an owned brain backing this same
        // {platform, project}, that entry already covers their memory — don't
        // double-query it. Economics are `owned`-like (no cross-charge, no seller
        // credit), enforced in buildRouterServer.
        if (includeSelf) {
            const ownTenantCovered = result.some(
                (e) => e.tenant.projectId === buyer.projectId && e.tenant.platformId === buyer.platformId,
            )
            if (!ownTenantCovered) {
                result.push({
                    // Synthetic entry — the buyer has no Brain row for their own store.
                    // Only id/externalId/projectId are read (labeling + logging); the
                    // charge path is skipped for `self`, so the cast is safe.
                    brain: { id: `self-${buyer.projectId}`, externalId: 'user-memory', projectId: buyer.projectId } as unknown as Brain,
                    tenant: { platformId: buyer.platformId, projectId: buyer.projectId },
                    relation: 'self',
                })
            }
        }

        // 3. Pinned public — include only PUBLISHED + PUBLIC **and FREE**. A PAID
        // brain must never be reachable by pinning: that would serve paid content
        // with no purchase — a direct revenue leak, and a divergence from the
        // single-brain path (resolveForConsumption REQUIRES an active purchase /
        // entitlement for a paid brain). A paid brain the buyer actually bought
        // already arrives above as `purchased`; pinning is only for free brains.
        for (const brainId of pinnedBrainIds) {
            if (seen.has(brainId)) {
                continue
            }
            const brain = await brainRepository().findOneBy({ id: brainId })
            if (isNil(brain)) {
                continue
            }
            const isPublic = brain.status === BrainStatus.PUBLISHED && brain.visibility === BrainVisibility.PUBLIC
            if (!isPublic || isBrainPaid(brain.pricingModel)) {
                continue
            }
            await include(brain, 'pinned_public')
        }

        return result
    },
})

/**
 * The publish gate (MR-13). Publishing is what makes a brain consumable by
 * strangers, so it's the right place to enforce the Brain Interface contract
 * (§13.2) and the trust artifact (§13.3) — rather than at create, where a
 * half-built DRAFT is legitimate.
 *
 * Rights attestation is enforced separately at MR-15; this is the structural
 * floor: conforms to v1, is actually versioned, and — if it's going PUBLIC —
 * says where its facts came from.
 */
function assertPublishable(brain: Brain): void {
    const problems: string[] = []
    if (brain.brainInterface !== BRAIN_INTERFACE_V1) {
        problems.push(`must conform to Brain Interface ${BRAIN_INTERFACE_V1} (found "${brain.brainInterface}")`)
    }
    if (brain.version === '0.0.0') {
        problems.push('must be versioned (0.0.0 is the unversioned default)')
    }
    if (brain.visibility === BrainVisibility.PUBLIC && isNil(brain.domain)) {
        problems.push('must declare a domain to be listed publicly')
    }
    if (brain.visibility === BrainVisibility.PUBLIC && (brain.card?.provenance ?? []).length === 0) {
        problems.push('must declare at least one provenance source on its Brain Card to be listed publicly')
    }
    if (problems.length > 0) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `Brain cannot be published: it ${problems.join('; it ')}.` },
        })
    }
}

/** The buy-side projection — drops the owner's projectId, status, visibility. */
function toCatalogBrain(brain: Brain): CatalogBrain {
    const paid = isBrainPaid(brain.pricingModel)
    return {
        id: brain.id,
        externalId: brain.externalId,
        name: brain.name,
        domain: brain.domain,
        brainInterface: brain.brainInterface,
        version: brain.version,
        rightsAttested: brain.rightsAttested,
        card: brain.card,
        pricingModel: brain.pricingModel,
        pricePerCallMicros: brain.pricePerCallMicros,
        monthlyPriceCents: brain.monthlyPriceCents,
        paid,
        entitlementCode: paid ? brainEntitlementCode(brain.externalId) : null,
        created: brain.created,
        updated: brain.updated,
    }
}

type ResolveConsumptionParams = {
    brainId: string
    callerProjectId: string
    callerPlatformId: string
}

type SetPricingParams = {
    id: string
    projectId: string
    request: UpdateBrainPricingRequest
}

type ListCatalogParams = {
    cursorRequest: string | null
    limit: number
    domain?: string
    search?: string
}

export type BrainConsumptionTarget = {
    brain: Brain
    tenant: { platformId: string, projectId: string }
}

/** How a buyer is entitled to a brain in the federation router. `self` is the
 * buyer's OWN memory — always a node in the fan-out so the Mesh Router is a single
 * entry point (one memory_search reaches personal memory + every entitled brain). */
export type BrainConsumptionRelation = 'self' | 'owned' | 'purchased' | 'pinned_public'

/** One entry in the federation router's entitled set. */
export type ConsumableBrain = {
    brain: Brain
    tenant: { platformId: string, projectId: string }
    relation: BrainConsumptionRelation
}

type ListConsumableParams = {
    buyer: { projectId: string, platformId: string }
    /** Brain ids the caller pins at connect (?brains=id1,id2). */
    pinnedBrainIds: string[]
    /** Include the buyer's own memory as a fan-out node. Default true — the whole
     * point of the single entry point. Set false to query ONLY entitled brains. */
    includeSelf?: boolean
}
