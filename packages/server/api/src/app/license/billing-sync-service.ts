import { createBillingClient } from '@activepieces/billing-client'
import { AppSystemProp } from '@activepieces/server-shared'
import { FastifyBaseLogger } from 'fastify'

import { system } from '../helper/system/system'

import { memoryCustomerExternalId } from '../flobyte/billing/lago-billing-bridge.service'
import { platformLicenseStateService } from './platform-license-state-service'

/**
 * Phase 7c — single source-of-truth integration with
 * billing.thinkfleet.ai (Lago).
 *
 * The platform_license_state table is the engine-facing cache.
 * billing.thinkfleet.ai is the actual source of truth: plans,
 * features, caps all live there. This service does NO mapping
 * between Lago plan names and internal tier names — it stores
 * whatever Lago returns.
 *
 * ⚠️ "Add a new plan in Lago and it just works" was NOT true, and the
 * gap cost money. Storing the code verbatim is right for THIS service,
 * but the engine reads the column back through a CLOSED set
 * (`LAGO_PLAN_CODES` in crates/license/src/features.rs). When Lago
 * renamed `memory-scale` to `memory-pro`, the engine stopped
 * recognising the code and its tier lookup rounded it down to Free:
 * every customer on the $249 plan was served the free tier, and
 * because nothing returned an error, nothing alerted.
 *
 * A new plan code now needs a row in `ci/billing-vocabulary.txt`,
 * which CI checks against this repo's plan list, the Lago seed AND the
 * engine's table. The engine no longer downgrades an unknown code — it
 * refuses writes loudly instead.
 *
 * Two things we read from Lago, both authoritative:
 *
 *   - subscription.plan_code → planTier, stored verbatim. It must be a
 *     code the vocabulary knows; see above.
 *
 *   - entitlements[memory.subjects].limit privilege → memoryCap.
 *     The only universal contract is the feature code itself —
 *     `memory.subjects` — which the engine treats as load-bearing.
 *     If the feature is attached but carries no limit, the customer
 *     gets the UNLIMITED_CAP sentinel.
 *
 *     If the feature is NOT attached at all, the cap is zero —
 *     writes refused. This is intentional: a paying customer whose
 *     plan forgot to attach the memory feature should get a loud
 *     error, not a silent free-tier downgrade.
 *
 * Sync is triggered by:
 *   - Manual "Sync from billing" button in the super-admin UI
 *   - Lago webhook on every `subscription.*` event
 *     (lago-webhook-controller.ts → autoSyncPlatformFromSubscription).
 *     This is the fast path: an upgrade lands within seconds.
 *   - Hourly reconcile job (license-reconcile-module.ts), which re-derives
 *     EVERY platform. The webhook is a single delivery with no retry we
 *     control — it is deliberately fail-soft so a sync error never makes
 *     Lago retry forever — so a dropped event would otherwise leave a
 *     platform pinned to a stale tier indefinitely. The job is the belt to
 *     the webhook's braces and is gated by
 *     AP_MEMORY_LICENSE_RECONCILE_ENABLED.
 */

// Read Lago config via system config (AP_LAGO_* env), matching the bridge and
// entitlement checker — NOT bare process.env (the platform prefixes env with
// AP_, so process.env.LAGO_API_KEY was always undefined in-cluster).
// NB: billing.thinkfleet.ai is the Lago WEB UI (serves HTML); the REST API is
// billing-api.thinkfleet.ai, and the client appends `/api/v1`, so the value
// must NOT include it.
const LAGO_API_URL_FALLBACK = 'https://billing-api.thinkfleet.ai'

// The subjects stock-limit (active canonical entities) is the headline plan
// ladder; its `limit` privilege IS the engine's memoryCap. Must match the
// `memory.subjects` feature seeded in scripts/seed-memory-lago.ts.
const MEMORY_SUBJECTS_FEATURE = 'memory.subjects'
const UNLIMITED_CAP = Number.MAX_SAFE_INTEGER

/**
 * Per-month usage-cap feature codes + privileges, confirmed from the
 * live memory-* Lago plans. Unlike memoryCap, monthly metering is
 * opt-in: an absent feature means "unlimited" (-1), not "blocked".
 *
 *   - memory.events_ingested.included_monthly → monthly events allowance
 *   - memory.predictions.included_monthly     → monthly predictions allowance
 *   - memory.active_triggers.limit            → behaviors cap
 *     (plans currently set NO value here → resolves to unlimited today)
 */
const EVENTS_INGESTED_FEATURE = 'memory.events_ingested'
const PREDICTIONS_FEATURE = 'memory.predictions'
const ACTIVE_TRIGGERS_FEATURE = 'memory.active_triggers'
const INCLUDED_MONTHLY_PRIVILEGE = 'included_monthly'
const LIMIT_PRIVILEGE = 'limit'

/** -1 = unlimited, matching how the engine treats a negative cap. */
const UNLIMITED_MONTHLY = -1

/**
 * Default for the no-subscription case. Customer exists in Lago but
 * has no active subscription → tiny free quota so the engine works
 * for evaluation without billing leakage. The "free" string here is
 * a label only; engine treats it identically to any other tier.
 */
const NO_SUBSCRIPTION_TIER = 'free'
const NO_SUBSCRIPTION_CAP = 500

/**
 * No-subscription monthly allowance. We mirror memoryCap's posture
 * here: NO_SUBSCRIPTION is the FREE allowance, not "unlimited". A
 * customer with no active sub should not get unlimited monthly events
 * or predictions, so we pick 0 (no free metered usage) to be safe.
 */
const NO_SUBSCRIPTION_MONTHLY = 0

export type SyncResult = {
    synced: boolean
    planTier: string
    memoryCap: number
    eventsMonthlyLimit: number
    predictionsMonthlyLimit: number
    behaviorsLimit: number
    features: string[]
    source: 'billing' | 'fallback'
}

export const billingSyncService = (log: FastifyBaseLogger) => ({
    async syncPlatform(platformId: string): Promise<SyncResult> {
        // PLATFORM-keyed: MemMesh runs against its own dedicated Lago org, so the
        // Lago customer external_id IS the platformId — deterministic, no mapping
        // table, no email lookup.
        const lagoCustomerIdResolved = memoryCustomerExternalId(platformId)

        const baseUrl = system.get(AppSystemProp.LAGO_API_URL) ?? LAGO_API_URL_FALLBACK
        const apiKey = system.get(AppSystemProp.LAGO_API_KEY)

        if (!apiKey) {
            log.warn(
                { lagoCustomerId: lagoCustomerIdResolved },
                'billing sync skipped: AP_LAGO_API_KEY not configured',
            )
            return this.applyNoSubscriptionDefault(platformId, 'fallback')
        }

        const client = createBillingClient({
            baseUrl,
            apiKey,
        })

        // Find the customer's active subscription. Lago returns the
        // full subscription list; we filter to status === 'active'
        // and take the first match. Multi-subscription customers
        // pick the first active one — fine for v1.
        let active
        try {
            const subs = await client.subscriptions.listByCustomer(lagoCustomerIdResolved)
            active = subs.find((s) => s.status === 'active')
        } catch (err) {
            log.warn(
                { err, lagoCustomerId: lagoCustomerIdResolved },
                'billing customer lookup failed; falling back to no-subscription default',
            )
            return this.applyNoSubscriptionDefault(platformId, 'fallback')
        }
        if (!active) {
            log.info(
                { lagoCustomerId: lagoCustomerIdResolved },
                'no active subscription for customer; applying no-subscription default',
            )
            return this.applyNoSubscriptionDefault(platformId, 'billing')
        }

        // Read entitlements. Plan tier name + cap + features list
        // come straight off Lago — no internal mapping table.
        let entitlements
        try {
            entitlements = await client.entitlements.forSubscription(active.external_id)
        } catch (err) {
            log.warn(
                { err, subscriptionId: active.external_id },
                'entitlements fetch failed; applying no-subscription default',
            )
            return this.applyNoSubscriptionDefault(platformId, 'fallback')
        }

        const planTier = active.plan_code
        const memoryCap = resolveMemoryCap(entitlements)
        const eventsMonthlyLimit = resolveEventsMonthlyLimit(entitlements)
        const predictionsMonthlyLimit = resolvePredictionsMonthlyLimit(entitlements)
        const behaviorsLimit = resolveBehaviorsLimit(entitlements)
        const features = entitlements.raw.map((e) => e.code)

        await platformLicenseStateService(log).upsert({
            platformId,
            planTier,
            memoryCap,
            eventsMonthlyLimit,
            predictionsMonthlyLimit,
            behaviorsLimit,
            features,
            revokedAt: null,
        })

        return {
            synced: true,
            planTier,
            memoryCap,
            eventsMonthlyLimit,
            predictionsMonthlyLimit,
            behaviorsLimit,
            features,
            source: 'billing',
        }
    },

    async applyNoSubscriptionDefault(
        platformId: string,
        source: 'billing' | 'fallback',
    ): Promise<SyncResult> {
        // Fallback = we could NOT reach billing (no API key, network error,
        // customer lookup threw). A transient failure must never downgrade a
        // known-good row to free/500 — preserve last-known-good. Only 'billing'
        // (Lago confirmed the customer has no active subscription — a real
        // cancellation) legitimately writes the free default. A brand-new
        // platform with no row yet still gets the free default even on
        // fallback, so the engine is usable from day one.
        if (source === 'fallback') {
            const existing = await platformLicenseStateService(log).get(platformId)
            if (existing) {
                log.warn(
                    { platformId, planTier: existing.planTier },
                    'billing sync: fallback (billing unreachable); preserving existing license row',
                )
                return {
                    synced: false,
                    planTier: existing.planTier,
                    memoryCap: Number(existing.memoryCap),
                    eventsMonthlyLimit: Number(existing.eventsMonthlyLimit),
                    predictionsMonthlyLimit: Number(existing.predictionsMonthlyLimit),
                    behaviorsLimit: Number(existing.behaviorsLimit),
                    features: existing.features ?? [],
                    source,
                }
            }
        }
        await platformLicenseStateService(log).upsert({
            platformId,
            planTier: NO_SUBSCRIPTION_TIER,
            memoryCap: NO_SUBSCRIPTION_CAP,
            eventsMonthlyLimit: NO_SUBSCRIPTION_MONTHLY,
            predictionsMonthlyLimit: NO_SUBSCRIPTION_MONTHLY,
            behaviorsLimit: NO_SUBSCRIPTION_MONTHLY,
            features: [],
            revokedAt: null,
        })
        return {
            synced: source === 'billing',
            planTier: NO_SUBSCRIPTION_TIER,
            memoryCap: NO_SUBSCRIPTION_CAP,
            eventsMonthlyLimit: NO_SUBSCRIPTION_MONTHLY,
            predictionsMonthlyLimit: NO_SUBSCRIPTION_MONTHLY,
            behaviorsLimit: NO_SUBSCRIPTION_MONTHLY,
            features: [],
            source,
        }
    },
})

/**
 * Resolve the cap from Lago entitlements. Three cases:
 *
 *   1. memory_item_count feature attached with a numeric `limit`
 *      privilege → use that number
 *   2. memory_item_count feature attached but no `limit` privilege
 *      → unlimited (UNLIMITED_CAP sentinel)
 *   3. feature not attached at all → cap = 0, writes refused
 *
 * Case 3 is the "paying customer with a misconfigured plan" path.
 * Better to fail loudly than silently downgrade to a free tier the
 * customer didn't agree to.
 */
function resolveMemoryCap(entitlements: {
    has: (code: string) => boolean
    privilege: (code: string, priv: string) => number | undefined | null
}): number {
    if (!entitlements.has(MEMORY_SUBJECTS_FEATURE)) {
        return 0
    }
    const override = entitlements.privilege(MEMORY_SUBJECTS_FEATURE, 'limit')
    if (typeof override === 'number' && override > 0) {
        return override
    }
    return UNLIMITED_CAP
}

type Entitlements = {
    has: (code: string) => boolean
    privilege: (code: string, priv: string) => number | undefined | null
}

/**
 * Resolve a per-month allowance from a Lago feature + privilege.
 *
 * Semantics differ from resolveMemoryCap on the "absent" case: monthly
 * metering is opt-in, so an absent feature means UNLIMITED (-1), not
 * blocked. Three cases:
 *
 *   1. feature absent                          → -1 (unlimited)
 *   2. feature present with numeric privilege  → that value
 *   3. feature present, no privilege value     → -1 (unlimited)
 */
function resolveMonthlyAllowance(
    entitlements: Entitlements,
    code: string,
    privilege: string,
): number {
    if (!entitlements.has(code)) {
        return UNLIMITED_MONTHLY
    }
    const value = entitlements.privilege(code, privilege)
    if (typeof value === 'number' && value >= 0) {
        return value
    }
    return UNLIMITED_MONTHLY
}

/** memory.events_ingested.included_monthly → monthly events allowance. */
function resolveEventsMonthlyLimit(entitlements: Entitlements): number {
    return resolveMonthlyAllowance(
        entitlements,
        EVENTS_INGESTED_FEATURE,
        INCLUDED_MONTHLY_PRIVILEGE,
    )
}

/** memory.predictions.included_monthly → monthly predictions allowance. */
function resolvePredictionsMonthlyLimit(entitlements: Entitlements): number {
    return resolveMonthlyAllowance(
        entitlements,
        PREDICTIONS_FEATURE,
        INCLUDED_MONTHLY_PRIVILEGE,
    )
}

/**
 * memory.active_triggers.limit → behaviors cap. Plans currently set no
 * value here, so this resolves to unlimited (-1) for every customer today.
 */
function resolveBehaviorsLimit(entitlements: Entitlements): number {
    return resolveMonthlyAllowance(
        entitlements,
        ACTIVE_TRIGGERS_FEATURE,
        LIMIT_PRIVILEGE,
    )
}
