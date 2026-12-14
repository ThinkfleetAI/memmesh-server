import { securityAccess } from '@activepieces/server-shared'
import { isNil, MemoryPlatformUsageResponse, PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'

import { lagoBillingBridge } from '../../../flobyte/billing/lago-billing-bridge.service'
import { countActiveSubjects } from '../memory-graph-service'
import { platformLicenseStateService } from '../../../license/platform-license-state-service'
import {
    MemoryFeature,
    MemoryMeter,
    MemoryPlanCode,
} from './memory-entitlements'

/**
 * Platform-admin billing snapshot — backs the admin-memory usage dashboard.
 *
 * PLATFORM-keyed: identity comes from `req.principal.platform.id` (same auth as
 * the license-controller platform-admin routes). Plan + limits are read from
 * the engine-facing platform_license_state cache; live meter/stock usage is
 * pulled from Lago via the quota service.
 *
 * FAIL-SOFT: a Lago outage never 500s this route. Plan + limits still render
 * from license-state, with `used: -1` (unknown) for any value we couldn't read.
 */

/** -1 sentinels per the MemoryPlatformUsageResponse contract. */
const UNKNOWN_USED = -1
const UNLIMITED = -1

/** Sentinel the Rust engine / sync use for "unlimited" caps (u64::MAX-ish). */
const UNLIMITED_THRESHOLD = Number.MAX_SAFE_INTEGER

/** Map a Lago plan code → human-readable name for the dashboard header. */
const PLAN_CODE_TO_NAME: Record<string, string> = {
    [MemoryPlanCode.FREE]: 'Memory Free',
    [MemoryPlanCode.STARTER]: 'Memory Starter',
    [MemoryPlanCode.GROWTH]: 'Memory Growth',
    [MemoryPlanCode.PRO]: 'Memory Pro',
    [MemoryPlanCode.ENTERPRISE]: 'Memory Enterprise',
}

function planName(code: string): string {
    return PLAN_CODE_TO_NAME[code] ?? code
}

/** Full list of memory feature codes the product defines. */
const ALL_MEMORY_FEATURES: string[] = Object.values(MemoryFeature)

/**
 * Normalize a bigint-string cap from license-state into the response contract:
 *   - negative or the unlimited sentinel → -1 (unlimited)
 *   - otherwise the numeric value
 */
function normalizeLimit(capString: string): number {
    const n = Number(capString)
    if (!Number.isFinite(n)) return UNLIMITED
    if (n < 0 || n >= UNLIMITED_THRESHOLD) return UNLIMITED
    return n
}

export const memoryPlatformUsageController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/usage', PlatformUsageRoute, async (req) => {
        const platformId = req.principal.platform.id

        // Plan + limits from the engine-facing license-state cache. This is the
        // authoritative, always-available source — it never depends on Lago
        // being reachable at request time.
        const license = await platformLicenseStateService(req.log).get(platformId)

        const planCode = license?.planTier ?? MemoryPlanCode.FREE
        const eventsLimit = license ? normalizeLimit(license.eventsMonthlyLimit) : UNLIMITED
        const predictionsLimit = license ? normalizeLimit(license.predictionsMonthlyLimit) : UNLIMITED
        const triggersLimit = license ? normalizeLimit(license.behaviorsLimit) : UNLIMITED
        const enabledFeatures = license?.features ?? []

        // Subjects limit: license-state stores memoryCap (the subjects cap the
        // engine enforces). Live used count is a cheap COUNT.
        const subjectsLimit = license ? normalizeLimit(license.memoryCap) : UNLIMITED
        let subjectsUsed = UNKNOWN_USED
        try {
            subjectsUsed = await countActiveSubjects(platformId)
        }
        catch (err) {
            req.log.warn({ err, platformId }, 'memory usage: countActiveSubjects failed (fail-soft)')
        }

        // Live meter usage from Lago, via the platform-keyed bridge
        // (fail-soft → null → -1 unknown). This is the same source the quota
        // service reads; the bridge already resolves the Lago customer
        // platform-first and returns null on any outage.
        const meterUsage = await lagoBillingBridge(req.log)
            .getMeterUsage(platformId)
            .catch((err: unknown) => {
                req.log.warn({ err, platformId }, 'memory usage: getMeterUsage failed (fail-soft)')
                return null
            })
        const eventsUsed = meterUsage?.[MemoryMeter.EVENTS_INGESTED] ?? UNKNOWN_USED
        const predictionsUsed = meterUsage?.[MemoryMeter.PREDICTIONS] ?? UNKNOWN_USED

        // Hosted portal URL (fail-soft → null).
        const portalUrl = await lagoBillingBridge(req.log)
            .getCustomerPortalUrlForPlatform(platformId)
            .catch((err) => {
                req.log.warn({ err, platformId }, 'memory usage: portalUrl failed (fail-soft)')
                return null
            })

        const response: MemoryPlatformUsageResponse = {
            platformId,
            plan: {
                code: planCode,
                tier: planCode,
                name: planName(planCode),
            },
            meters: {
                eventsIngested: { used: eventsUsed, limit: eventsLimit },
                predictions: { used: predictionsUsed, limit: predictionsLimit },
            },
            stock: {
                subjects: { used: subjectsUsed, limit: subjectsLimit },
                // TODO: no active-triggers counter exists yet (no trigger store
                // in this product). Report 0 used until one lands.
                activeTriggers: { used: 0, limit: triggersLimit },
            },
            features: {
                available: ALL_MEMORY_FEATURES,
                enabled: enabledFeatures,
            },
            portalUrl: portalUrl ?? null,
            fetchedAt: new Date().toISOString(),
        }
        return response
    })
}

const PlatformUsageRoute = {
    config: {
        security: securityAccess.platformAdminOnly([
            PrincipalType.USER,
            PrincipalType.SERVICE,
        ]),
    },
    schema: {
        tags: ['memory-billing'],
        description: 'Platform-admin: usage + limits snapshot for this platform (plan, metered usage, subject/trigger stock, feature flags, portal URL). Plan + limits from platform_license_state; live usage from Lago. Fail-soft: Lago down → limits still render with used=-1.',
        response: {
            200: Type.Object({
                platformId: Type.String(),
                plan: Type.Object({
                    code: Type.String(),
                    tier: Type.String(),
                    name: Type.String(),
                }),
                meters: Type.Object({
                    eventsIngested: Type.Object({ used: Type.Number(), limit: Type.Number() }),
                    predictions: Type.Object({ used: Type.Number(), limit: Type.Number() }),
                }),
                stock: Type.Object({
                    subjects: Type.Object({ used: Type.Number(), limit: Type.Number() }),
                    activeTriggers: Type.Object({ used: Type.Number(), limit: Type.Number() }),
                }),
                features: Type.Object({
                    available: Type.Array(Type.String()),
                    enabled: Type.Array(Type.String()),
                }),
                portalUrl: Type.Union([Type.String(), Type.Null()]),
                fetchedAt: Type.String(),
            }),
        },
    },
}
