import {
    ActivepiecesError,
    BrainPricingModel,
    BrainStatus,
    BrainVisibility,
    ErrorCode,
} from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The commerce layer (MR-13 — runbook §13).
 *
 * Three rules, all of which are the difference between "a registry" and "a
 * marketplace":
 *
 *   1. Per-brain entitlement — a METERED brain requires the buyer's plan to
 *      carry `memory.brain.<externalId>`. A free brain needs only a MeshKey,
 *      and the OWNER never pays to reach their own brain.
 *   2. The publish gate — PUBLISHED is what exposes a brain to strangers, so
 *      that's where the Brain Interface + provenance floor is enforced.
 *   3. The catalog projection — never leaks the seller's projectId, and never
 *      surfaces anything that isn't PUBLISHED + PUBLIC.
 *
 * The repo, project service, quota service and paginator are mocked: pure unit.
 */

const h = vi.hoisted(() => ({
    findOneBy: vi.fn(),
    update: vi.fn(),
    getPlatformId: vi.fn(),
    assertEntitledCode: vi.fn(),
    paginate: vi.fn(),
    getSellerByProjectId: vi.fn(),
}))

vi.mock('../../../../src/app/marketplace/seller-account.service', () => ({
    sellerAccountService: () => ({ getByProjectId: h.getSellerByProjectId }),
}))

vi.mock('../../../../src/app/core/db/repo-factory', () => ({
    repoFactory: () => (): Record<string, unknown> => ({
        findOneBy: h.findOneBy,
        update: h.update,
        createQueryBuilder: () => {
            const qb: Record<string, unknown> = {}
            qb.where = () => qb
            qb.andWhere = () => qb
            return qb
        },
    }),
}))
vi.mock('../../../../src/app/brain/brain-entity', () => ({ BrainEntity: {} }))
vi.mock('../../../../src/app/project/project-service', () => ({
    projectService: { getPlatformId: h.getPlatformId },
}))
vi.mock('../../../../src/app/chatbot/agent-memory/billing/memory-quota.service', () => ({
    memoryQuotaService: () => ({ assertEntitledCode: h.assertEntitledCode }),
}))
vi.mock('../../../../src/app/helper/pagination/build-paginator', () => ({
    buildPaginator: (): Record<string, unknown> => ({ paginate: h.paginate }),
}))
vi.mock('../../../../src/app/helper/pagination/pagination-utils', () => ({
    paginationHelper: {
        decodeCursor: (): Record<string, unknown> => ({}),
        createPage: (data: unknown): unknown => ({ data }),
    },
}))

import { brainService } from '../../../../src/app/brain/brain-service'

const log = {} as never

function brainRow(over: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id: 'b1',
        projectId: 'proj-seller',
        externalId: 'sec-edgar-financials',
        name: 'SEC EDGAR',
        domain: 'finance',
        brainInterface: 'v1',
        version: '2026.07.0',
        visibility: BrainVisibility.PUBLIC,
        status: BrainStatus.PUBLISHED,
        rightsAttested: true,
        card: { provenance: [{ source: 'SEC EDGAR', license: 'public-domain' }] },
        pricingModel: BrainPricingModel.FREE,
        pricePerCallMicros: null,
        monthlyPriceCents: null,
        created: '2026-07-01T00:00:00.000Z',
        updated: '2026-07-01T00:00:00.000Z',
        ...over,
    }
}

const METERED = { pricingModel: BrainPricingModel.METERED, pricePerCallMicros: 2000 }

async function expectErrorCode(promise: Promise<unknown>, code: ErrorCode): Promise<void> {
    try {
        await promise
        throw new Error(`expected ${code}, but the call resolved`)
    }
    catch (err) {
        expect(err).toBeInstanceOf(ActivepiecesError)
        expect((err as ActivepiecesError).error.code).toBe(code)
    }
}

beforeEach(() => {
    vi.clearAllMocks()
    h.getPlatformId.mockResolvedValue('plat-seller')
    h.assertEntitledCode.mockResolvedValue(undefined)
    // Default: the seller is fully onboarded and payable.
    h.getSellerByProjectId.mockResolvedValue({ id: 'sa1', payoutsEnabled: true })
})

describe('per-brain entitlement (§13.5)', () => {
    it('requires memory.brain.<externalId> for a metered brain', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ ...METERED }))

        await brainService(log).resolveForConsumption({
            brainId: 'b1',
            callerProjectId: 'proj-buyer',
            callerPlatformId: 'plat-buyer',
        })

        expect(h.assertEntitledCode).toHaveBeenCalledWith(
            'plat-buyer',
            'memory.brain.sec-edgar-financials',
        )
    })

    it('403s a buyer who has not bought the metered brain', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ ...METERED }))
        h.assertEntitledCode.mockRejectedValue(new ActivepiecesError({
            code: ErrorCode.FEATURE_DISABLED,
            params: { message: 'not on your plan' },
        }))

        await expectErrorCode(
            brainService(log).resolveForConsumption({
                brainId: 'b1',
                callerProjectId: 'proj-buyer',
                callerPlatformId: 'plat-buyer',
            }),
            ErrorCode.FEATURE_DISABLED,
        )
    })

    it('does not charge a FREE brain against any entitlement', async () => {
        h.findOneBy.mockResolvedValue(brainRow())   // FREE by default

        await brainService(log).resolveForConsumption({
            brainId: 'b1',
            callerProjectId: 'proj-buyer',
            callerPlatformId: 'plat-buyer',
        })

        expect(h.assertEntitledCode).not.toHaveBeenCalled()
    })

    it('lets the OWNER reach their own metered brain without an entitlement', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ projectId: 'proj-seller', ...METERED }))

        await brainService(log).resolveForConsumption({
            brainId: 'b1',
            callerProjectId: 'proj-seller',
            callerPlatformId: 'plat-seller',
        })

        expect(h.assertEntitledCode).not.toHaveBeenCalled()
    })
})

describe('publish gate', () => {
    const publish = async (over: Record<string, unknown>): Promise<unknown> => {
        h.findOneBy.mockResolvedValue(brainRow({ status: BrainStatus.DRAFT, ...over }))
        return brainService(log).update({
            id: 'b1',
            projectId: 'proj-seller',
            request: { status: BrainStatus.PUBLISHED },
        })
    }

    it('rejects an unversioned brain', async () => {
        await expectErrorCode(publish({ version: '0.0.0' }), ErrorCode.VALIDATION)
    })

    it('rejects a public brain with no provenance on its card', async () => {
        await expectErrorCode(publish({ card: {} }), ErrorCode.VALIDATION)
    })

    it('rejects a public brain with no domain', async () => {
        await expectErrorCode(publish({ domain: null }), ErrorCode.VALIDATION)
    })

    it('rejects a brain that does not conform to Brain Interface v1', async () => {
        await expectErrorCode(publish({ brainInterface: 'v0' }), ErrorCode.VALIDATION)
    })

    it('allows a conforming brain through', async () => {
        await publish({})
        expect(h.update).toHaveBeenCalledWith(
            { id: 'b1', projectId: 'proj-seller' },
            expect.objectContaining({ status: BrainStatus.PUBLISHED }),
        )
    })

    // MR-14: a paid brain must not go live if its seller can't be paid —
    // otherwise buyers are charged for earnings that have nowhere to land.
    it('refuses to publish a PAID brain when the seller has no payout account', async () => {
        h.getSellerByProjectId.mockResolvedValue(null)
        await expectErrorCode(publish({ ...METERED }), ErrorCode.VALIDATION)
    })

    it('refuses to publish a PAID brain when the seller is not payouts-enabled yet', async () => {
        h.getSellerByProjectId.mockResolvedValue({ id: 'sa1', payoutsEnabled: false })
        await expectErrorCode(publish({ ...METERED }), ErrorCode.VALIDATION)
    })

    it('still publishes a FREE brain with no payout account — free needs no wallet', async () => {
        h.getSellerByProjectId.mockResolvedValue(null)
        await publish({})
        expect(h.update).toHaveBeenCalledWith(
            { id: 'b1', projectId: 'proj-seller' },
            expect.objectContaining({ status: BrainStatus.PUBLISHED }),
        )
    })

    it('does not gate a non-publishing update', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ version: '0.0.0', card: {} }))
        await brainService(log).update({
            id: 'b1',
            projectId: 'proj-seller',
            request: { name: 'Renamed' },
        })
        expect(h.update).toHaveBeenCalled()
    })
})

describe('catalog projection', () => {
    it('never leaks the seller projectId, status or visibility', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ ...METERED }))

        const entry = await brainService(log).getCatalogOneOrThrow({ brainId: 'b1' })

        expect(entry).not.toHaveProperty('projectId')
        expect(entry).not.toHaveProperty('status')
        expect(entry).not.toHaveProperty('visibility')
        expect(entry.paid).toBe(true)
        expect(entry.entitlementCode).toBe('memory.brain.sec-edgar-financials')
    })

    it('marks a free brain as unmetered with no entitlement code', async () => {
        h.findOneBy.mockResolvedValue(brainRow())

        const entry = await brainService(log).getCatalogOneOrThrow({ brainId: 'b1' })

        expect(entry.paid).toBe(false)
        expect(entry.entitlementCode).toBeNull()
    })

    it('404s a DRAFT brain — a buyer must not read an unpublished card by id', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ status: BrainStatus.DRAFT }))
        await expectErrorCode(
            brainService(log).getCatalogOneOrThrow({ brainId: 'b1' }),
            ErrorCode.ENTITY_NOT_FOUND,
        )
    })

    it('404s a PRIVATE brain', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ visibility: BrainVisibility.PRIVATE }))
        await expectErrorCode(
            brainService(log).getCatalogOneOrThrow({ brainId: 'b1' }),
            ErrorCode.ENTITY_NOT_FOUND,
        )
    })

    it('404s an UNLISTED brain — reachable by id, never enumerated or browsable', async () => {
        h.findOneBy.mockResolvedValue(brainRow({ visibility: BrainVisibility.UNLISTED }))
        await expectErrorCode(
            brainService(log).getCatalogOneOrThrow({ brainId: 'b1' }),
            ErrorCode.ENTITY_NOT_FOUND,
        )
    })

    it('projects a listed page through the catalog shape', async () => {
        h.paginate.mockResolvedValue({ data: [brainRow(), brainRow({ id: 'b2', ...METERED })], cursor: {} })

        const page = await brainService(log).listCatalog({ cursorRequest: null, limit: 20 })

        expect(page.data).toHaveLength(2)
        expect(page.data.map((b) => b.paid)).toEqual([false, true])
        expect(page.data[0]).not.toHaveProperty('projectId')
    })
})
