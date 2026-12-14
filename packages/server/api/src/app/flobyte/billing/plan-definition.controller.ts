import { AppSystemProp, securityAccess } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    ErrorCode,
    FloByteAdminImpersonateResponse,
    FloByteAdminPlatformDetail,
    FloByteAdminPlatformSummary,
    FloByteAdminProjectSummary,
    isNil,
    PrincipalType,
    UpdateMarketplaceSettingsRequest,
    UserPrincipal,
} from '@activepieces/shared'
import { marketplaceSettingsService } from '../../marketplace/marketplace-settings.service'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import dayjs from 'dayjs'
import { FastifyRequest } from 'fastify'
import { accessTokenManager } from '../../authentication/lib/access-token-manager'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { agentMemoryService } from '../../chatbot/agent-memory/agent-memory-item-service'
import { transaction } from '../../core/db/transaction'
import { system } from '../../helper/system/system'
import { platformLicenseStateService } from '../../license/platform-license-state-service'
import { platformRepo, platformService } from '../../platform/platform.service'
import { projectRepo, projectService } from '../../project/project-service'
import { userRepo, userService } from '../../user/user-service'
import { billingSyncService } from '../../license/billing-sync-service'
import { floByteBillingService, floBytePlanRepo } from './billing.service'
import { lagoBillingBridge } from './lago-billing-bridge.service'
import { floBytePlanDefinitionService } from './plan-definition.service'

/**
 * Super-admin console API (prefix /v1/flobyte-admin).
 *
 * This is the focused restore of the controller stripped in 0e26551c: it
 * re-enables the cross-tenant views the plan-management + super-admin pages
 * depend on — organizations list/detail, all-users, and impersonation.
 *
 * Adapted for the memory product: the chatbot/flow features were removed in
 * the strip, so the old per-org chatbot/agent/flow counts are replaced with
 * memory-object counts (the metric that matters here). Plan create/update/
 * delete and plan-assignment were intentionally left out of this restore;
 * /plans is exposed read-only so the Plans tab still renders.
 *
 * Every mutating/cross-tenant route is gated by assertSuperAdmin (email
 * allowlist from AP_SUPER_ADMIN_EMAIL) on top of the platform-admin base auth.
 */
async function assertSuperAdmin(request: FastifyRequest): Promise<void> {
    const principal = request.principal as UserPrincipal
    if (principal.type !== PrincipalType.USER) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'Super admin access required' },
        })
    }
    const superAdminEmails = (system.get(AppSystemProp.SUPER_ADMIN_EMAIL) ?? '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length > 0)
    const user = await userService.getOneOrFail({ id: principal.id })
    const identity = await userIdentityService(request.log).getOneOrFail({ id: user.identityId })
    if (!superAdminEmails.includes(identity.email.toLowerCase())) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'Super admin access required' },
        })
    }
}

export const floBytePlanDefinitionController: FastifyPluginAsyncTypebox = async (fastify) => {

    // ─── Plan Definitions (read-only) ─────────────────────────────────────────
    // Read kept so the Plans tab renders. Create/update/delete were not part of
    // this focused restore; assign-plan IS restored below (it's the operator
    // path that steers a platform's Lago subscription — see that route).

    fastify.get('/plans', ListRequest, async (request) => {
        await assertSuperAdmin(request)
        return floBytePlanDefinitionService.list()
    })

    // ─── Lago plans (source of truth for what's assignable) ───────────────────
    // The Assign Plan dropdown is driven by the memory Lago org's plan catalog,
    // NOT the local flobyte_plan_definition table (which is empty for the memory
    // product — plans live in Lago, per "Lago is source of truth"). Returns []
    // if Lago is disabled/unreachable.
    fastify.get('/lago-plans', ListRequest, async (request) => {
        await assertSuperAdmin(request)
        return lagoBillingBridge(request.log).listPlans()
    })

    // ─── Assign a plan to a platform (super admin) ───────────────────────────
    // The console's "Assign Plan" action. Wired for the MEMORY product: the
    // memory cap and feature flags are driven by Lago (source of truth), so
    // assigning a plan MUST create/steer the platform's Lago subscription — not
    // just flip a local row. Identity is PLATFORM-keyed (customer external_id =
    // platformId, subscription = `${platformId}-memory`); it never touches the
    // email-keyed flobyte/engageit provisioning path.
    //
    // Flow: (1) mirror the plan name onto the local plan row for console
    // display, (2) provision the Lago subscription — idempotent, an existing
    // `${platformId}-memory` subscription is changed in place, (3) sync the
    // license-state cache so the cap/tier reflect the new plan immediately
    // instead of waiting for the next webhook / hourly reconcile.
    //
    // No inline payment is captured here: Lago invoices per the plan's own
    // config, so a comped internal plan must be priced $0 (recurring + meters)
    // in Lago for this to be free.
    fastify.post('/platforms/:platformId/assign-plan', {
        ...security,
        schema: {
            params: Type.Object({ platformId: Type.String() }),
            // planCode (a real Lago plan code, from the Lago-sourced dropdown) is
            // preferred. planDefinitionId is kept for the legacy local-catalog
            // path. Exactly one must be supplied.
            body: Type.Object({
                planCode: Type.Optional(Type.String()),
                planDefinitionId: Type.Optional(Type.String()),
            }),
        },
    }, async (request) => {
        await assertSuperAdmin(request)
        const { platformId } = request.params
        const { planCode, planDefinitionId } = request.body

        if (isNil(planCode) && isNil(planDefinitionId)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'planCode or planDefinitionId is required' },
            })
        }

        const platform = await platformService.getOneOrThrow(platformId)

        // Resolve the plan's Lago code + display name. Prefer the Lago code
        // (source of truth); fall back to the local definition's name, which
        // provisionAccount maps to a code.
        let resolvedPlanCode: string | undefined
        let planDisplayName: string
        if (!isNil(planCode)) {
            const lagoPlan = await lagoBillingBridge(request.log).findPlan(planCode)
            resolvedPlanCode = planCode
            planDisplayName = lagoPlan?.name ?? planCode
        }
        else {
            const planDef = await floBytePlanDefinitionService.getById(planDefinitionId!)
            planDisplayName = planDef.name
        }

        // (1) Console display — reflect the assigned plan name on the local row.
        // The enforced cap comes from Lago via syncPlatform (step 3), not here.
        await floByteBillingService(request.log).update({
            platformId,
            plan: planDisplayName,
        })

        // (2) Lago (source of truth) — create/steer the platform's memory
        // subscription. platformId-keyed and idempotent (fail-soft: returns
        // false if Lago is disabled/unreachable rather than throwing).
        const owner = await userService.getMetaInformation({ id: platform.ownerId })
        const accountName =
            `${owner?.firstName ?? ''} ${owner?.lastName ?? ''}`.trim() ||
            owner?.email ||
            platform.name
        const lagoProvisioned = await lagoBillingBridge(request.log).provisionAccount({
            // Customer identity is the platformId; email is only the customer's
            // contact attribute. Fall back to a synthetic address if the owner
            // has none, so provisioning still succeeds.
            email: owner?.email ?? `${platformId}@platforms.memmesh.local`,
            productKey: 'memory',
            platformId,
            accountName,
            planName: planDisplayName,
            planCode: resolvedPlanCode,
        })

        // (3) Refresh the license-state cache so the cap/tier update now.
        const sync = await billingSyncService(request.log).syncPlatform(platformId)

        request.log.info(
            {
                platformId,
                planName: planDisplayName,
                planCode: resolvedPlanCode,
                lagoProvisioned,
                planTier: sync.planTier,
                memoryCap: sync.memoryCap,
                source: sync.source,
            },
            'Super admin assigned plan to platform',
        )

        return {
            success: true,
            planName: planDisplayName,
            lagoProvisioned,
            planTier: sync.planTier,
            memoryCap: sync.memoryCap,
        }
    })

    // ─── Marketplace economics (MR-14) ────────────────────────────────────────
    // The take rate lives here, not in an env var, so changing the platform's
    // cut is a console action rather than a deploy. Powers Plan Management →
    // Settings.

    fastify.get('/marketplace-settings', ListRequest, async (request) => {
        await assertSuperAdmin(request)
        return marketplaceSettingsService.get()
    })

    fastify.put('/marketplace-settings', {
        ...security,
        schema: { body: UpdateMarketplaceSettingsRequest },
    }, async (request) => {
        await assertSuperAdmin(request)
        const updated = await marketplaceSettingsService.update(request.body)
        request.log.info(
            { takeRateBps: updated.takeRateBps, payoutsEnabled: updated.payoutsEnabled },
            'Marketplace settings updated by super admin',
        )
        return updated
    })

    // ─── Super Admin: Users across all platforms ──────────────────────────────

    fastify.get('/users', {
        ...security,
        schema: {
            querystring: Type.Object({
                cursor: Type.Optional(Type.String()),
                limit: Type.Optional(Type.Number()),
            }),
        },
    }, async (request) => {
        await assertSuperAdmin(request)
        const { cursor, limit } = request.query
        return userService.listAll({
            cursorRequest: cursor ?? null,
            limit: limit ?? 50,
        })
    })

    // ─── Platform List (enriched) ────────────────────────────────────────────

    fastify.get('/platforms', ListPlatformsRequest, async (request) => {
        await assertSuperAdmin(request)
        const platforms = await platformService.getAll()
        const plans = await floBytePlanRepo().find()
        const plansByPlatformId = Object.fromEntries(plans.map((p) => [p.platformId, p]))
        const memoryByPlatform = await agentMemoryService(request.log).countByPlatform()
        // Lago-assigned plan per platform (platform_license_state.planTier),
        // synced from the Lago subscription webhook. Keyed by platformId.
        const licenseStates = await platformLicenseStateService(request.log).list()
        const lagoByPlatform = Object.fromEntries(licenseStates.map((s) => [s.platformId, s.planTier]))

        const results: FloByteAdminPlatformSummary[] = await Promise.all(
            platforms.map(async (platform) => {
                const [userCount, projectCount] = await Promise.all([
                    userService.countByPlatformId(platform.id),
                    projectRepo().count({ where: { platformId: platform.id } }),
                ])
                return {
                    id: platform.id,
                    name: platform.name,
                    plan: plansByPlatformId[platform.id]?.plan ?? null,
                    lagoPlan: lagoByPlatform[platform.id] ?? null,
                    userCount,
                    projectCount,
                    memoryItemCount: memoryByPlatform[platform.id] ?? 0,
                    created: platform.created,
                }
            }),
        )
        return results
    })

    // ─── Platform Detail ─────────────────────────────────────────────────────

    fastify.get('/platforms/:platformId', {
        ...security,
        schema: {
            params: Type.Object({ platformId: Type.String() }),
        },
    }, async (request) => {
        await assertSuperAdmin(request)
        const { platformId } = request.params
        const platform = await platformService.getOneOrThrow(platformId)

        const plans = await floBytePlanRepo().find({ where: { platformId } })
        const planName = plans.length > 0 ? (plans[0].plan ?? null) : null
        const licenseState = await platformLicenseStateService(request.log).get(platformId)

        const projects = await projectRepo().find({ where: { platformId } })
        const projectIds = projects.map((p) => p.id)

        const [userCount, users, memoryByProject] = await Promise.all([
            userService.countByPlatformId(platformId),
            userRepo().find({
                where: { platformId },
                take: 50,
                order: { created: 'DESC' },
            }),
            agentMemoryService(request.log).countByProjectIds(projectIds),
        ])

        let totalMemoryCount = 0
        const projectSummaries: FloByteAdminProjectSummary[] = projects.map((project) => {
            const memoryItemCount = memoryByProject[project.id] ?? 0
            totalMemoryCount += memoryItemCount
            return {
                id: project.id,
                displayName: project.displayName,
                type: project.type,
                created: project.created,
                memoryItemCount,
            }
        })

        // Enrich users with identity info
        const userSummaries = await Promise.all(
            users.map(async (user) => {
                const identity = await userIdentityService(request.log).getBasicInformation(user.identityId)
                return {
                    id: user.id,
                    email: identity.email,
                    firstName: identity.firstName,
                    lastName: identity.lastName,
                    platformRole: user.platformRole,
                    status: user.status,
                    created: user.created,
                }
            }),
        )

        const result: FloByteAdminPlatformDetail = {
            id: platform.id,
            name: platform.name,
            created: platform.created,
            updated: platform.updated,
            plan: planName,
            lagoPlan: licenseState?.planTier ?? null,
            userCount,
            projectCount: projects.length,
            memoryItemCount: totalMemoryCount,
            users: userSummaries,
            projects: projectSummaries,
        }
        return result
    })

    // ─── Delete Platform (cascade) ───────────────────────────────────────────
    // Restored but made resilient: the strip removed several tables the old
    // cascade referenced, so each raw delete is guarded — a since-removed table
    // is skipped instead of aborting the whole operation. Memory items for the
    // platform's projects are cleaned up so nothing is orphaned.

    fastify.delete('/platforms/:platformId', {
        ...security,
        schema: {
            params: Type.Object({ platformId: Type.String() }),
        },
    }, async (request, reply) => {
        await assertSuperAdmin(request)
        const { platformId } = request.params

        // Verify platform exists
        await platformService.getOneOrThrow(platformId)

        await transaction(async (entityManager) => {
            const projects = await projectRepo(entityManager).find({ where: { platformId } })
            const projectIds = projects.map((p) => p.id)

            // Best-effort cleanup of tables that may or may not exist post-strip.
            // Guarded so a missing relation (undefined_table = 42P01) is skipped
            // rather than aborting the whole delete.
            const guardedDelete = async (sql: string, params: unknown[]): Promise<void> => {
                try {
                    await entityManager.query(sql, params)
                }
                catch (err) {
                    const code = (err as { code?: string })?.code
                    if (code === '42P01') return // relation does not exist — skip
                    throw err
                }
            }

            if (projectIds.length > 0) {
                await guardedDelete('DELETE FROM "clawdbot_memory_item" WHERE "projectId" = ANY($1)', [projectIds])
                await projectRepo(entityManager).delete({ platformId })
            }
            // Platform-scoped memory items with no project (platform scope).
            await guardedDelete('DELETE FROM "clawdbot_memory_item" WHERE "platformId" = $1', [platformId])

            // Tables with RESTRICT/NO ACTION on platformId — guarded individually.
            await guardedDelete('DELETE FROM signing_key WHERE "platformId" = $1', [platformId])
            await guardedDelete('DELETE FROM flobyte_signing_key WHERE "platformId" = $1', [platformId])
            await guardedDelete('DELETE FROM piece_tag WHERE "platformId" = $1', [platformId])
            await guardedDelete('DELETE FROM tag WHERE "platformId" = $1', [platformId])
            await guardedDelete('DELETE FROM user_invitation WHERE "platformId" = $1', [platformId])
            await guardedDelete('DELETE FROM project_role WHERE "platformId" = $1', [platformId])

            // Delete billing plan
            await floBytePlanRepo(entityManager).delete({ platformId })

            // Platform references user (ownerId RESTRICT), so delete platform before users
            await platformRepo(entityManager).delete({ id: platformId })

            // Delete users last (after platform FK is gone)
            await userRepo(entityManager).delete({ platformId })
        })

        return reply.status(204).send()
    })

    // ─── Impersonate User ────────────────────────────────────────────────────

    fastify.post('/impersonate', {
        ...security,
        schema: {
            body: Type.Object({
                userId: Type.String(),
            }),
        },
    }, async (request) => {
        await assertSuperAdmin(request)
        const { userId } = request.body

        const targetUser = await userService.getOneOrFail({ id: userId })
        const identity = await userIdentityService(request.log).getOneOrFail({ id: targetUser.identityId })

        if (isNil(targetUser.platformId)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityId: userId, entityType: 'user', message: 'User has no platform' },
            })
        }

        // Get first project for this user
        const project = await projectService.getUserProjectOrThrow(userId)

        const principal: UserPrincipal = {
            id: targetUser.id,
            type: PrincipalType.USER,
            platform: {
                id: targetUser.platformId,
            },
            tokenVersion: identity.tokenVersion ?? undefined,
            // Record the super-admin behind this impersonated session so
            // downstream audit (the memory engine's x-impersonator-id) can
            // attribute the real actor. request.principal is the admin here.
            impersonatedBy: request.principal.id,
        }

        // 1 hour expiration
        const token = await accessTokenManager.generateToken(
            principal,
            dayjs.duration(1, 'hour').asSeconds(),
        )

        const result: FloByteAdminImpersonateResponse = {
            token,
            projectId: project.id,
            platformId: targetUser.platformId,
        }
        return result
    })
}

const security = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const ListRequest = { ...security }
const ListPlatformsRequest = { ...security }
