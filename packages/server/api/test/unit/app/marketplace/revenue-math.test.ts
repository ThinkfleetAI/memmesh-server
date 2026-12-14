import {
    BrainPricingModel,
    inferenceCostCentsFor,
    InferenceOp,
    inferenceUnitsFor,
    chargesMonthly,
    chargesPerCall,
    grossCentsFor,
    isBrainPaid,
    splitRevenue,
    validatePricing,
} from '@activepieces/shared'
import { describe, expect, it } from 'vitest'

/**
 * The money math (MR-14).
 *
 * Pure functions, but they decide what a real person is paid, so they get
 * tested harder than their line count suggests. The properties that matter:
 *
 *   - the split is CONSERVATIVE: platform fee + seller net === gross, always.
 *     Rounding each half independently can invent or destroy a cent, and a cent
 *     that exists on neither side of the ledger is a reconciliation bug.
 *   - per-call prices are sub-cent, so they're stored in micros. Rounding to
 *     cents per-call would floor every realistic price to zero.
 *   - a brain can't be priced in a way that silently earns its seller nothing.
 */

describe('splitRevenue', () => {
    it('takes the platform cut off the top', () => {
        expect(splitRevenue(10_000, 2000)).toEqual({
            platformFeeCents: 2000,      // 20% of $100
            inferenceCostCents: 0,       // no COGS configured
            sellerNetCents: 8000,        // seller keeps $80
        })
    })

    // The seller served those calls uncapped so their PAID brain never went dark;
    // we fronted the inference. Recover it from the revenue the calls earned.
    it('recovers fronted inference cost from the seller, after the take rate', () => {
        expect(splitRevenue(10_000, 2000, 1500)).toEqual({
            platformFeeCents: 2000,      // 20% of gross
            inferenceCostCents: 1500,    // COGS we fronted
            sellerNetCents: 6500,        // gross - fee - cogs
        })
    })

    // A seller must NEVER end a period owing us money for serving their own brain.
    // The price floor is meant to prevent this; if it's ever breached, the
    // platform eats the difference rather than sending a bill to someone who just
    // made a sale.
    it('never drives the seller negative — the platform eats a COGS overrun', () => {
        const split = splitRevenue(1_000, 2000, 99_999)
        expect(split.sellerNetCents).toBe(0)
        expect(split.sellerNetCents).toBeGreaterThanOrEqual(0)
        // Only what the revenue could actually cover is recovered.
        expect(split.inferenceCostCents).toBe(800)
        expect(split.platformFeeCents + split.inferenceCostCents + split.sellerNetCents).toBe(1_000)
    })

    it('conserves every cent — fee + net always equals gross', () => {
        // Deliberately awkward: amounts and rates that don't divide evenly.
        const cases = [
            [1, 2000], [3, 3333], [7, 1500], [99, 2000], [101, 2500],
            [12_345, 1750], [999_999, 3000], [1, 10_000], [1, 0],
        ] as const
        for (const [gross, bps] of cases) {
            const { platformFeeCents, sellerNetCents } = splitRevenue(gross, bps)
            expect(platformFeeCents + sellerNetCents).toBe(gross)
            expect(platformFeeCents).toBeGreaterThanOrEqual(0)
            expect(sellerNetCents).toBeGreaterThanOrEqual(0)
        }
    })

    it('gives everything to the seller at a 0% take rate', () => {
        expect(splitRevenue(5000, 0)).toEqual({ platformFeeCents: 0, inferenceCostCents: 0, sellerNetCents: 5000 })
    })

    it('gives everything to the platform at a 100% take rate', () => {
        expect(splitRevenue(5000, 10_000)).toEqual({ platformFeeCents: 5000, inferenceCostCents: 0, sellerNetCents: 0 })
    })
})

describe('grossCentsFor', () => {
    const perCall = (micros: number) => ({
        pricingModel: BrainPricingModel.METERED,
        pricePerCallMicros: micros,
        monthlyPriceCents: null,
    })

    it('bills metered calls at the per-call rate', () => {
        // 2000 micros/call = $2 per 1,000 calls. 10,000 calls → $20.00 → 2000¢.
        expect(grossCentsFor({ pricing: perCall(2000), calls: 10_000, subscriptions: 0 })).toBe(2000)
    })

    it('does not floor a sub-cent per-call price to zero', () => {
        // The bug micros exist to prevent: 0.2¢/call over 1,000 calls is $2, not $0.
        const gross = grossCentsFor({ pricing: perCall(2000), calls: 1000, subscriptions: 0 })
        expect(gross).toBe(200)
    })

    it('bills a subscription per active subscriber', () => {
        const pricing = {
            pricingModel: BrainPricingModel.SUBSCRIPTION,
            pricePerCallMicros: null,
            monthlyPriceCents: 4900,
        }
        expect(grossCentsFor({ pricing, calls: 999, subscriptions: 3 })).toBe(14_700)
    })

    it('ignores calls for a SUBSCRIPTION brain and subs for a METERED one', () => {
        const sub = {
            pricingModel: BrainPricingModel.SUBSCRIPTION,
            pricePerCallMicros: 2000,   // stale value; the model doesn't use it
            monthlyPriceCents: 1000,
        }
        expect(grossCentsFor({ pricing: sub, calls: 1_000_000, subscriptions: 1 })).toBe(1000)

        expect(grossCentsFor({ pricing: perCall(2000), calls: 1000, subscriptions: 50 })).toBe(200)
    })

    it('bills HYBRID as monthly PLUS per-call', () => {
        const pricing = {
            pricingModel: BrainPricingModel.HYBRID,
            pricePerCallMicros: 2000,
            monthlyPriceCents: 4900,
        }
        // 2 subs × $49 = $98, plus 10,000 calls × $2/1k = $20 → $118.
        expect(grossCentsFor({ pricing, calls: 10_000, subscriptions: 2 })).toBe(11_800)
    })

    it('earns nothing on a FREE brain no matter the traffic', () => {
        const pricing = {
            pricingModel: BrainPricingModel.FREE,
            pricePerCallMicros: null,
            monthlyPriceCents: null,
        }
        expect(grossCentsFor({ pricing, calls: 5_000_000, subscriptions: 100 })).toBe(0)
    })
})

describe('pricing model predicates', () => {
    it('classifies which models bill which way', () => {
        expect(chargesPerCall(BrainPricingModel.METERED)).toBe(true)
        expect(chargesPerCall(BrainPricingModel.HYBRID)).toBe(true)
        expect(chargesPerCall(BrainPricingModel.SUBSCRIPTION)).toBe(false)
        expect(chargesPerCall(BrainPricingModel.FREE)).toBe(false)

        expect(chargesMonthly(BrainPricingModel.SUBSCRIPTION)).toBe(true)
        expect(chargesMonthly(BrainPricingModel.HYBRID)).toBe(true)
        expect(chargesMonthly(BrainPricingModel.METERED)).toBe(false)
        expect(chargesMonthly(BrainPricingModel.FREE)).toBe(false)
    })

    it('treats everything except FREE as paid (→ needs an entitlement)', () => {
        expect(isBrainPaid(BrainPricingModel.FREE)).toBe(false)
        expect(isBrainPaid(BrainPricingModel.METERED)).toBe(true)
        expect(isBrainPaid(BrainPricingModel.SUBSCRIPTION)).toBe(true)
        expect(isBrainPaid(BrainPricingModel.HYBRID)).toBe(true)
    })
})

describe('validatePricing', () => {
    it('rejects a METERED brain with no per-call rate — it would earn nothing', () => {
        expect(validatePricing({ pricingModel: BrainPricingModel.METERED }))
            .toContainEqual(expect.stringContaining('per-call price is required'))
    })

    it('rejects a SUBSCRIPTION brain with no monthly price', () => {
        expect(validatePricing({ pricingModel: BrainPricingModel.SUBSCRIPTION }))
            .toContainEqual(expect.stringContaining('monthly price is required'))
    })

    it('requires BOTH prices for HYBRID', () => {
        expect(validatePricing({ pricingModel: BrainPricingModel.HYBRID, pricePerCallMicros: 2000 }))
            .toContainEqual(expect.stringContaining('monthly price is required'))
        expect(validatePricing({ pricingModel: BrainPricingModel.HYBRID, monthlyPriceCents: 4900 }))
            .toContainEqual(expect.stringContaining('per-call price is required'))
    })

    it('rejects a price the model does not use', () => {
        expect(validatePricing({ pricingModel: BrainPricingModel.FREE, pricePerCallMicros: 2000 }))
            .toContainEqual(expect.stringContaining('meaningless'))
        expect(validatePricing({ pricingModel: BrainPricingModel.METERED, pricePerCallMicros: 2000, monthlyPriceCents: 4900 }))
            .toContainEqual(expect.stringContaining('meaningless'))
    })

    /**
     * The floor exists because a seller pricing below our inference cost means
     * EVERY call loses the platform money: we'd owe them revenue AND eat the
     * COGS of serving it. A rational seller would happily do this to farm volume.
     */
    it('rejects a per-call price below the platform floor', () => {
        // Floor = 2000 micros/call ($2 per 1,000). Seller tries $0.50 per 1,000.
        expect(validatePricing(
            { pricingModel: BrainPricingModel.METERED, pricePerCallMicros: 500 },
            2000,
        )).toContainEqual(expect.stringContaining('below the platform minimum'))
    })

    it('accepts a price at exactly the floor', () => {
        expect(validatePricing(
            { pricingModel: BrainPricingModel.METERED, pricePerCallMicros: 2000 },
            2000,
        )).toEqual([])
    })

    it('applies no floor when none is configured (default 0)', () => {
        expect(validatePricing({ pricingModel: BrainPricingModel.METERED, pricePerCallMicros: 1 }))
            .toEqual([])
    })

    it('accepts each well-formed model', () => {
        expect(validatePricing({ pricingModel: BrainPricingModel.FREE })).toEqual([])
        expect(validatePricing({ pricingModel: BrainPricingModel.METERED, pricePerCallMicros: 2000 })).toEqual([])
        expect(validatePricing({ pricingModel: BrainPricingModel.SUBSCRIPTION, monthlyPriceCents: 4900 })).toEqual([])
        expect(validatePricing({
            pricingModel: BrainPricingModel.HYBRID,
            pricePerCallMicros: 2000,
            monthlyPriceCents: 4900,
        })).toEqual([])
    })
})

describe('inference units — covering model spend', () => {
    /**
     * The bug this table exists to prevent: `/context/batch` takes up to 500
     * subjects per call. If a batch cost the same as a single build, one request
     * could burn 500× the inference for 1× the meter. Per-item ops MUST scale.
     */
    it('scales per-item ops with the batch size', () => {
        const one = inferenceUnitsFor(InferenceOp.BUILD_CONTEXT_PER_SUBJECT, 1)
        const fiveHundred = inferenceUnitsFor(InferenceOp.BUILD_CONTEXT_PER_SUBJECT, 500)

        expect(fiveHundred).toBe(one * 500)
    })

    it('scales an embedding backfill with the batch', () => {
        expect(inferenceUnitsFor(InferenceOp.EMBED_PER_ITEM, 10_000))
            .toBe(inferenceUnitsFor(InferenceOp.EMBED_PER_ITEM, 1) * 10_000)
    })

    it('prices LLM ops above embedding ops', () => {
        // A reflect (LLM synthesis over many memories) must never look as cheap
        // as a single embedding lookup, or the meter under-counts what it costs.
        expect(inferenceUnitsFor(InferenceOp.REFLECT))
            .toBeGreaterThan(inferenceUnitsFor(InferenceOp.SEARCH))
        expect(inferenceUnitsFor(InferenceOp.INGEST_MEDIA))
            .toBeGreaterThan(inferenceUnitsFor(InferenceOp.SEARCH))
        expect(inferenceUnitsFor(InferenceOp.PREDICT_COHORT))
            .toBeGreaterThan(inferenceUnitsFor(InferenceOp.PREDICT))
    })

    it('never charges less than one unit', () => {
        expect(inferenceUnitsFor(InferenceOp.SEARCH, 0)).toBeGreaterThan(0)
        expect(inferenceUnitsFor(InferenceOp.EMBED_PER_ITEM, -5)).toBeGreaterThan(0)
    })

    it('converts units to cents at the configured rate', () => {
        // 100 units at 500 micros/unit = 50,000 micros = 5 cents.
        expect(inferenceCostCentsFor(100, 500)).toBe(5)
        // Inert by default: no rate configured → no cost netted.
        expect(inferenceCostCentsFor(1_000_000, 0)).toBe(0)
    })
})
