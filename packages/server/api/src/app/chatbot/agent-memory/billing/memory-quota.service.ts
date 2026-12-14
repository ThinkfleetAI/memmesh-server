/*
 * MemMesh commercial licensing & entitlement enforcement.
 * Licensed under the Elastic License 2.0 (see licenses/ELASTIC-LICENSE-2.0.txt and LICENSING.md).
 * Copyright ThinkFleet. Source-available, not MIT.
 */
import { EntitlementSet } from '@activepieces/billing-client'
import { ActivepiecesError, ErrorCode, InferenceOp, inferenceUnitsFor, isNil, PlatformUsageMetric } from '@activepieces/shared'
import { randomUUID } from 'crypto'
import { FastifyBaseLogger } from 'fastify'
import { lagoBillingBridge } from '../../../flobyte/billing/lago-billing-bridge.service'
import { lagoEntitlementChecker } from '../../../flobyte/billing/lago-entitlement-checker.service'
import {
    MEMORY_DEFAULT_BOOLEAN_FEATURES,
    MEMORY_DEFAULT_LIMITS,
    MemoryFeature,
    MemoryMeter,
    MemoryPrivilege,
} from './memory-entitlements'

/**
 * Memory entitlement + quota service. Reads from Lago (via the existing
 * entitlement checker), enforces caps at the request boundary, and reports
 * usage events back to Lago meters for metered features.
 *
 * Fail-soft on Lago outage: falls back to MEMORY_DEFAULT_LIMITS rather than
 * blocking paying customers when the billing service is unreachable.
 *
 * Request-scoped: instantiate once per request and reuse — entitlements are
 * memoized on the instance to avoid repeat Lago round-trips during a single
 * handler invocation.
 */
export const memoryQuotaService = (log: FastifyBaseLogger) => {
    const entitlementsByPlatform = new Map<string, EntitlementSet | null>()
    const meterUsageByPlatform = new Map<string, Record<string, number> | null>()

    async function getEntitlements(platformId: string): Promise<EntitlementSet | null> {
        if (entitlementsByPlatform.has(platformId)) {
            return entitlementsByPlatform.get(platformId) ?? null
        }
        const ents = await lagoEntitlementChecker(log).getEntitlements(platformId)
        entitlementsByPlatform.set(platformId, ents)
        return ents
    }

    async function assertEntitledCode(platformId: string, code: string): Promise<void> {
        const ents = await getEntitlements(platformId)
        const allowed = isNil(ents)
            ? MEMORY_DEFAULT_BOOLEAN_FEATURES.has(code as MemoryFeature)
            : ents.has(code)
        if (!allowed) {
            throw new ActivepiecesError({
                code: ErrorCode.FEATURE_DISABLED,
                params: {
                    message: `Memory feature "${code}" is not enabled on your plan. Upgrade at https://billing.thinkfleet.ai.`,
                },
            })
        }
    }

    async function getMeterUsage(platformId: string): Promise<Record<string, number> | null> {
        if (meterUsageByPlatform.has(platformId)) {
            return meterUsageByPlatform.get(platformId) ?? null
        }
        const usage = await lagoBillingBridge(log).getMeterUsage(platformId)
        meterUsageByPlatform.set(platformId, usage)
        return usage
    }

    return {
        /**
         * Read the numeric limit for a feature. Returns the entitled value, or
         * the in-code default if Lago is silent. `null` means "unlimited"
         * (privilege absent on an attached feature, per Lago convention).
         */
        async getLimit(
            platformId: string,
            feature: MemoryFeature,
            privilege: string = MemoryPrivilege.LIMIT,
        ): Promise<number | null> {
            const ents = await getEntitlements(platformId)
            const fallback = MEMORY_DEFAULT_LIMITS[
                feature as keyof typeof MEMORY_DEFAULT_LIMITS
            ] ?? null
            if (isNil(ents)) return fallback
            const v = ents.privilege(feature, privilege)
            if (v === null) return fallback // feature not attached → use default
            if (v === undefined) return null // attached but unlimited
            return v
        },

        /**
         * Assert a boolean feature is entitled (vertical, on-device, etc.).
         * Throws FEATURE_DISABLED with the feature code when the plan lacks it.
         * Lago outage → falls back to MEMORY_DEFAULT_BOOLEAN_FEATURES (deny by
         * default for verticals).
         */
        async assertEntitled(platformId: string, feature: MemoryFeature): Promise<void> {
            await assertEntitledCode(platformId, feature)
        },

        /**
         * Charge model spend. EVERY LLM/embedding-backed operation calls this.
         *
         * Before it existed, only predictions were metered — search, context
         * assembly (including 500-subject batches), reflect, dedup, embedding
         * backfill, media ingestion, behaviour discovery and the vertical
         * estimators all ran unmetered and uncapped. A free user could sit on
         * /context/batch and spend our inference budget without limit.
         *
         * `enforce: false` meters WITHOUT capping. That's for marketplace serving:
         * a PAID brain must never go dark because its seller hit a bundle, so we
         * serve it, record the units, and net the cost off the seller's payout at
         * settlement. Everywhere else, enforce.
         */
        async chargeInference(args: {
            platformId: string
            op: InferenceOp
            /** Batch size for per-item ops (subjects in a batch, items in a backfill). */
            quantity?: number
            enforce?: boolean
            properties?: Record<string, string | number | boolean>
        }): Promise<number> {
            const units = inferenceUnitsFor(args.op, args.quantity ?? 1)

            if (args.enforce !== false) {
                await this.assertWithinMeterLimit({
                    platformId: args.platformId,
                    feature: MemoryFeature.INFERENCE_UNITS,
                    meter: MemoryMeter.INFERENCE_UNITS,
                    metric: PlatformUsageMetric.MEMORY_INFERENCE_UNITS,
                })
            }

            void this.trackUsage({
                platformId: args.platformId,
                meter: MemoryMeter.INFERENCE_UNITS,
                amount: units,
                properties: { op: args.op, ...args.properties },
            })
            return units
        },

        /**
         * Assert an arbitrary boolean feature CODE is entitled. Same semantics
         * as assertEntitled, but not typed to the MemoryFeature union — for
         * codes minted at runtime, i.e. the per-brain marketplace entitlement
         * `memory.brain.<externalId>` (runbook §13.5), where the set of valid
         * codes is the set of published brains and can't be enumerated here.
         *
         * Fails CLOSED on a Lago outage (MEMORY_DEFAULT_BOOLEAN_FEATURES is
         * empty), which is the right call for a paid brain: better to 403 a
         * buyer than to serve a seller's memory for free.
         */
        assertEntitledCode,

        /**
         * Assert that adding `delta` to the current count keeps it within the
         * plan limit for this feature. `null` (unlimited) always passes.
         * Throws QUOTA_EXCEEDED tagged with the supplied PlatformUsageMetric.
         */
        async assertWithinLimit(args: {
            platformId: string
            feature: MemoryFeature
            metric: PlatformUsageMetric
            current: number
            delta?: number
            privilege?: string
        }): Promise<void> {
            const limit = await this.getLimit(
                args.platformId,
                args.feature,
                args.privilege ?? MemoryPrivilege.LIMIT,
            )
            if (isNil(limit)) return // unlimited
            const projected = args.current + (args.delta ?? 1)
            if (projected > limit) {
                throw new ActivepiecesError({
                    code: ErrorCode.QUOTA_EXCEEDED,
                    params: { metric: args.metric },
                })
            }
        },

        /**
         * Assert that the meter's period-to-date usage + `delta` stays within
         * the plan's `included_monthly` privilege for the corresponding
         * feature. Reads usage from Lago and compares against the entitled
         * limit. Used for flow-limit features (predictions, events ingested).
         *
         * Lago outage → fail-soft (allow). The Lago side still meters via
         * trackUsage when the next event lands; this gate just doesn't
         * pre-empt during the outage window.
         */
        async assertWithinMeterLimit(args: {
            platformId: string
            feature: MemoryFeature
            meter: MemoryMeter
            metric: PlatformUsageMetric
            delta?: number
        }): Promise<void> {
            const limit = await this.getLimit(
                args.platformId,
                args.feature,
                MemoryPrivilege.INCLUDED_MONTHLY,
            )
            if (isNil(limit)) return // unlimited
            const usage = await getMeterUsage(args.platformId)
            if (isNil(usage)) return // Lago down → fail-soft
            const current = usage[args.meter] ?? 0
            const projected = current + (args.delta ?? 1)
            if (projected > limit) {
                throw new ActivepiecesError({
                    code: ErrorCode.QUOTA_EXCEEDED,
                    params: { metric: args.metric },
                })
            }
        },

        /**
         * Report a usage event to Lago meters (fire-and-forget). Used for
         * metered features (predictions/mo, events ingested/mo) — the meter
         * code matches one of MemoryMeter. Returns the success flag so callers
         * can choose to log on failure; never throws.
         */
        async trackUsage(args: {
            platformId: string
            meter: MemoryMeter
            amount?: number
            properties?: Record<string, string | number | boolean>
        }): Promise<boolean> {
            return lagoBillingBridge(log).reportUsage({
                platformId: args.platformId,
                metricCode: args.meter,
                transactionId: randomUUID(),
                properties: {
                    ...args.properties,
                    amount: args.amount ?? 1,
                },
            })
        },
    }
}

export type MemoryQuotaService = ReturnType<typeof memoryQuotaService>
