import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common'

/**
 * What a seller charges for a brain (runbook §13.5 "pricing knobs a seller
 * sets"). Hybrid: a brain can charge per call, per month, or both.
 *
 * These are first-class columns on `brain`, NOT fields on the jsonb Brain Card.
 * The card is a display manifest; this is money — the settlement job has to
 * join and aggregate on it, and it has to be constrained (a negative price must
 * be impossible at the DB level, not just in a form).
 */

export enum BrainPricingModel {
    /** Consumable by any MeshKey. No entitlement, no revenue, no payout. */
    FREE = 'FREE',
    /** Charged per brain_call. */
    METERED = 'METERED',
    /** Flat monthly fee for unlimited (fair-use) access. */
    SUBSCRIPTION = 'SUBSCRIPTION',
    /** Monthly base fee AND a per-call rate on top. */
    HYBRID = 'HYBRID',
}

/**
 * Per-call price in MICROS (millionths of a cent-unit... precisely: 1e-6 USD).
 *
 * A realistic per-call price is a fraction of a cent — at $2 per 1,000 calls
 * that's 0.2¢, which is 2000 micros. Storing cents would round every call to
 * zero, so the unit has to be smaller than the price. Integers throughout: no
 * floats anywhere near money.
 */
export const MICROS_PER_USD = 1_000_000

export const BrainPricing = Type.Object({
    pricingModel: Type.Enum(BrainPricingModel),
    /** Per-call rate in micro-USD. Null unless METERED or HYBRID. */
    pricePerCallMicros: Nullable(Type.Number({ minimum: 0 })),
    /** Monthly fee in cents. Null unless SUBSCRIPTION or HYBRID. */
    monthlyPriceCents: Nullable(Type.Number({ minimum: 0 })),
})
export type BrainPricing = Static<typeof BrainPricing>

export const UpdateBrainPricingRequest = Type.Object({
    pricingModel: Type.Enum(BrainPricingModel),
    pricePerCallMicros: Type.Optional(Type.Number({ minimum: 0, maximum: 100_000_000 })),
    monthlyPriceCents: Type.Optional(Type.Number({ minimum: 0, maximum: 10_000_000 })),
})
export type UpdateBrainPricingRequest = Static<typeof UpdateBrainPricingRequest>

/** True when consuming this brain requires the buyer to have bought it. */
export function isBrainPaid(pricingModel: BrainPricingModel): boolean {
    return pricingModel !== BrainPricingModel.FREE
}

/** Does this model bill per call? */
export function chargesPerCall(model: BrainPricingModel): boolean {
    return model === BrainPricingModel.METERED || model === BrainPricingModel.HYBRID
}

/** Does this model bill a monthly fee? */
export function chargesMonthly(model: BrainPricingModel): boolean {
    return model === BrainPricingModel.SUBSCRIPTION || model === BrainPricingModel.HYBRID
}

/**
 * Reject prices the model doesn't use, and require the ones it does — so a
 * METERED brain can't be published with a null rate (which would silently earn
 * its seller nothing).
 */
export function validatePricing(p: UpdateBrainPricingRequest, minPricePerCallMicros = 0): string[] {
    const problems: string[] = []
    if (chargesPerCall(p.pricingModel) && !p.pricePerCallMicros) {
        problems.push('a per-call price is required for METERED and HYBRID pricing')
    }
    // A price below our inference cost means every call loses the platform money:
    // we'd owe the seller revenue AND eat the COGS of serving it.
    if (chargesPerCall(p.pricingModel)
        && p.pricePerCallMicros
        && minPricePerCallMicros > 0
        && p.pricePerCallMicros < minPricePerCallMicros) {
        const floor = ((minPricePerCallMicros * 1000) / MICROS_PER_USD).toFixed(2)
        problems.push(`the per-call price is below the platform minimum of $${floor} per 1,000 calls`)
    }
    if (chargesMonthly(p.pricingModel) && !p.monthlyPriceCents) {
        problems.push('a monthly price is required for SUBSCRIPTION and HYBRID pricing')
    }
    if (!chargesPerCall(p.pricingModel) && p.pricePerCallMicros) {
        problems.push(`a per-call price is meaningless for ${p.pricingModel} pricing`)
    }
    if (!chargesMonthly(p.pricingModel) && p.monthlyPriceCents) {
        problems.push(`a monthly price is meaningless for ${p.pricingModel} pricing`)
    }
    return problems
}

/** Gross earned by a brain in a period. Integer cents, rounded once at the end. */
export function grossCentsFor(args: {
    pricing: BrainPricing
    calls: number
    subscriptions: number
}): number {
    const { pricing, calls, subscriptions } = args
    const callMicros = chargesPerCall(pricing.pricingModel)
        ? calls * (pricing.pricePerCallMicros ?? 0)
        : 0
    const monthlyCents = chargesMonthly(pricing.pricingModel)
        ? subscriptions * (pricing.monthlyPriceCents ?? 0)
        : 0
    // micros are 1e-6 USD; cents are 1e-2 USD → 10,000 micros per cent.
    return Math.round(callMicros / 10_000) + monthlyCents
}
