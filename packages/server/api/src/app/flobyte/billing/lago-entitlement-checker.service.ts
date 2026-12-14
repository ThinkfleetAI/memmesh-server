import { BillingClient, createBillingClient, Entitlement, EntitlementSet } from '@activepieces/billing-client'
import { AppSystemProp } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { system } from '../../helper/system/system'
import { memoryCustomerExternalId } from './lago-billing-bridge.service'

/**
 * Observation-only Lago entitlement checker. During the rollout we run BOTH
 * the flobyte legacy check (authoritative) and a parallel Lago check
 * (observation only). When divergence rate is 0, we flip the source of truth.
 *
 * Memory keys Lago by `platformId` directly (MemMesh's dedicated Lago org), so
 * entitlements are queried per-PLATFORM and unioned across that platform's
 * active memory subscriptions.
 *
 * Caching: in-memory per-pod, 60s TTL. Keyed by platformId (= Lago customer
 * external_id).
 */

const CACHE_TTL_MS = 60_000
const cache = new Map<string, { expiresAt: number, ents: EntitlementSet }>()
const subCheckCache = new Map<string, { expiresAt: number, hasActive: boolean }>()

let cachedClient: BillingClient | null | undefined

function getClient(log: FastifyBaseLogger): BillingClient | null {
    if (cachedClient !== undefined) return cachedClient
    const enabled = (system.get(AppSystemProp.LAGO_ENABLED) ?? '').toLowerCase() === 'true'
    if (!enabled) {
        cachedClient = null
        return null
    }
    const baseUrl = system.get(AppSystemProp.LAGO_API_URL)
    const apiKey = system.get(AppSystemProp.LAGO_API_KEY)
    if (isNil(baseUrl) || isNil(apiKey)) {
        log.warn('LAGO_ENABLED=true but URL/KEY missing; entitlement checker disabled')
        cachedClient = null
        return null
    }
    cachedClient = createBillingClient({ baseUrl, apiKey })
    return cachedClient
}

/**
 * Fetch all entitlements across every active subscription for this email.
 * Returns the union as an EntitlementSet, deduplicating by feature code
 * (when the same feature appears in multiple subs, the FIRST occurrence wins —
 * order is alphabetical by plan code).
 */
async function fetchUnionedEntitlements(
    client: BillingClient,
    customerExternalIdValue: string,
    log: FastifyBaseLogger,
): Promise<EntitlementSet | null> {
    const now = Date.now()
    // Cache keyed by Lago customer external_id (platform-keyed callers and the
    // legacy email-keyed callers converge on the same key for a given customer).
    const cacheKey = customerExternalIdValue
    const hit = cache.get(cacheKey)
    if (hit && hit.expiresAt > now) return hit.ents

    try {
        const subs = await client.subscriptions.listByCustomer(customerExternalIdValue)
        const active = subs.filter((s) => s.status === 'active')
        const allEnts: Entitlement[] = []
        const seen = new Set<string>()

        // Sort by external_id so iteration order is stable
        active.sort((a, b) => (a.external_id ?? '').localeCompare(b.external_id ?? ''))

        for (const sub of active) {
            const ents = await client.entitlements.listForSubscription(sub.external_id)
            for (const ent of ents) {
                if (seen.has(ent.code)) continue
                seen.add(ent.code)
                allEnts.push(ent)
            }
        }

        const set = client.entitlements.buildSet(allEnts)
        cache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, ents: set })
        return set
    }
    catch (err) {
        log.warn({ err, customer: customerExternalIdValue }, 'Lago entitlement fetch failed (observe mode, ignored)')
        return null
    }
}

export const lagoEntitlementChecker = (log: FastifyBaseLogger) => ({
    /**
     * Fire-and-forget observation. Looks up the platform's owner email,
     * fetches the union of entitlements across all active subscriptions
     * for that email, and logs divergence vs the legacy gate decision.
     * Never affects request flow.
     */
    async observe(args: {
        platformId: string
        lagoFeatureCodes: string[]
        legacyAllow: boolean
        routeUrl: string
    }): Promise<void> {
        const client = getClient(log)
        if (isNil(client)) return

        // PLATFORM-keyed: the Lago customer external_id IS the platformId.
        const customerId = memoryCustomerExternalId(args.platformId)

        const ents = await fetchUnionedEntitlements(client, customerId, log)
        if (isNil(ents)) return

        const lagoAllow = args.lagoFeatureCodes.some((code) => ents.has(code))
        if (lagoAllow === args.legacyAllow) return  // agreement

        log.warn({
            event: 'lago_entitlement_divergence',
            platformId: args.platformId,
            customer: customerId,
            routeUrl: args.routeUrl,
            lagoFeatureCodes: args.lagoFeatureCodes,
            legacyAllow: args.legacyAllow,
            lagoAllow,
        }, `entitlement divergence: legacy=${args.legacyAllow} lago=${lagoAllow}`)
    },

    /**
     * Fetch the full entitlement set (union across active subs). Returns null
     * when Lago is disabled, unreachable, or the platform's email can't be
     * resolved — callers MUST treat null as "I don't know" and fall back to
     * their default limits (don't lock out paying customers on outage).
     *
     * Used by metric-specific quota services (e.g. memoryQuotaService) that
     * need to read NUMERIC privileges (`limit`, `included_monthly`) rather
     * than just check boolean feature presence.
     */
    async getEntitlements(platformId: string): Promise<EntitlementSet | null> {
        const client = getClient(log)
        if (isNil(client)) return null
        return fetchUnionedEntitlements(client, memoryCustomerExternalId(platformId), log)
    },

    /**
     * Authoritative check — for the future Step 5b flip when we're confident
     * Lago state matches the legacy flags.
     */
    async check(platformId: string, lagoFeatureCodes: string[]): Promise<boolean | null> {
        const client = getClient(log)
        if (isNil(client)) return null
        const ents = await fetchUnionedEntitlements(client, memoryCustomerExternalId(platformId), log)
        if (isNil(ents)) return null
        return lagoFeatureCodes.some((code) => ents.has(code))
    },

    /**
     * Lightweight check: does this platform's owner have ANY active Lago
     * subscription? Used by the trial-lockout middleware to decide "have
     * they paid?" — strictly less work than the entitlement union.
     *
     * Returns:
     *   - `true`  → at least one active subscription
     *   - `false` → customer exists in Lago but no active subscription
     *   - `null`  → Lago disabled, unreachable, or platform email unresolved.
     *               Caller MUST treat null as "I don't know" and fall back
     *               to its own predicate (don't lock out paying customers
     *               on a Lago outage).
     */
    async hasActiveSubscription(platformId: string): Promise<boolean | null> {
        const client = getClient(log)
        if (isNil(client)) return null
        const customerId = memoryCustomerExternalId(platformId)

        const now = Date.now()
        const hit = subCheckCache.get(customerId)
        if (hit && hit.expiresAt > now) return hit.hasActive

        try {
            const subs = await client.subscriptions.listByCustomer(customerId)
            const hasActive = subs.some((s) => s.status === 'active')
            subCheckCache.set(customerId, { expiresAt: now + CACHE_TTL_MS, hasActive })
            return hasActive
        }
        catch (err) {
            log.warn({ err, customer: customerId }, 'Lago active-sub check failed (fail-soft, returning null)')
            return null
        }
    },

    /** Invalidate caches for a platform (after a plan change). */
    invalidatePlatform(platformId: string): void {
        const customerId = memoryCustomerExternalId(platformId)
        cache.delete(customerId)
        subCheckCache.delete(customerId)
    },
})
