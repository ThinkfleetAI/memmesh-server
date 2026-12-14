import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common'

/**
 * Platform-wide marketplace economics (runbook §13.5, MR-14).
 *
 * The take rate is deliberately NOT a constant in code: it's the number most
 * likely to move (per COGS, per competitive pressure, eventually per seller),
 * and moving it must not require a deploy. Super-admin owns it from the Plan
 * Management → Settings tab.
 *
 * Stored as a single row (SETTINGS_SINGLETON_ID). Basis points, not percent,
 * so 12.5% is representable without floats: 2000 bps = 20%.
 */

export const MARKETPLACE_SETTINGS_SINGLETON_ID = 'marketplace_settings'

export const MarketplaceSettings = Type.Object({
    ...BaseModelSchema,
    /** Platform's cut of gross marketplace revenue, in basis points (2000 = 20%). */
    takeRateBps: Type.Number({ minimum: 0, maximum: 10_000 }),
    /**
     * Don't cut a Stripe transfer below this. Small balances carry forward to
     * the next settlement rather than being paid out (and eaten by fees).
     */
    minPayoutCents: Type.Number({ minimum: 0 }),
    /**
     * Master switch. Off = revenue still accrues and is attributed, but no money
     * moves. This is the safe default: attribution is reversible, payouts aren't.
     */
    payoutsEnabled: Type.Boolean(),
    currency: Type.String(),

    /**
     * What ONE INFERENCE UNIT costs us, in micro-USD. (A unit ≈ one embedding or
     * one short reranker pass; see INFERENCE_UNITS for the per-op weights.)
     *
     * This is the single place model spend becomes money. It does two jobs:
     *
     *   1. Marketplace: inference a SELLER burned serving a buyer is netted off
     *      their payout. A paid brain is never capped — the seller is earning on
     *      those calls and can afford the COGS — so instead of blocking the call
     *      we bill the cost against the revenue it earned.
     *   2. It sets the floor a seller may charge (minPricePerCallMicros), so
     *      nobody can price a brain below what it costs us to serve.
     *
     * 0 (default) = no netting; behaves exactly as before it existed. Set it once
     * you have measured real engine spend per unit.
     */
    inferenceCostPerUnitMicros: Type.Number({ minimum: 0 }),

    /**
     * The floor a seller may charge per call, in micro-USD. Must be >= our
     * inference cost, or a seller could price a brain such that every call
     * loses us money — we'd owe them revenue AND eat the COGS.
     */
    minPricePerCallMicros: Type.Number({ minimum: 0 }),
})
export type MarketplaceSettings = Static<typeof MarketplaceSettings>

export const UpdateMarketplaceSettingsRequest = Type.Object({
    takeRateBps: Type.Optional(Type.Number({ minimum: 0, maximum: 10_000 })),
    minPayoutCents: Type.Optional(Type.Number({ minimum: 0 })),
    payoutsEnabled: Type.Optional(Type.Boolean()),
    inferenceCostPerUnitMicros: Type.Optional(Type.Number({ minimum: 0 })),
    minPricePerCallMicros: Type.Optional(Type.Number({ minimum: 0 })),
})
export type UpdateMarketplaceSettingsRequest = Static<typeof UpdateMarketplaceSettingsRequest>

export const DEFAULT_TAKE_RATE_BPS = 2000       // 20%
export const DEFAULT_MIN_PAYOUT_CENTS = 2500    // $25

/**
 * Split a gross amount into the platform's cut, the inference we fronted, and
 * the seller's net.
 *
 *   gross = platformFee + inferenceCost + sellerNet
 *
 * Order matters and is deliberate: the take rate is charged on GROSS (our cut of
 * the sale), then the inference we fronted on the seller's behalf is recovered.
 * The seller nets what's left.
 *
 * `sellerNetCents` is clamped at 0: a seller can never end a period OWING us
 * money for serving their own brain. If inference somehow exceeded revenue —
 * which the `minPricePerCallMicros` floor is there to prevent — the platform
 * eats the difference rather than sending a bill to someone who just made a
 * sale. Getting that wrong turns a good month into a debt notice.
 */
export function splitRevenue(
    grossCents: number,
    takeRateBps: number,
    inferenceCostCents = 0,
): { platformFeeCents: number, inferenceCostCents: number, sellerNetCents: number } {
    // Round the FEE, then derive net by subtraction, so the parts sum to gross
    // exactly. Rounding each independently can lose or invent a cent.
    const platformFeeCents = Math.round((grossCents * takeRateBps) / 10_000)
    const recovered = Math.min(inferenceCostCents, Math.max(0, grossCents - platformFeeCents))
    return {
        platformFeeCents,
        inferenceCostCents: recovered,
        sellerNetCents: grossCents - platformFeeCents - recovered,
    }
}
