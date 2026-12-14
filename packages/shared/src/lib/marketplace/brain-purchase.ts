import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * The buy side of a paid brain (MR-14b).
 *
 * How a buyer pays depends on how the seller priced it:
 *
 *   SUBSCRIPTION / HYBRID → a real Stripe subscription for the monthly fee.
 *                           Stripe charges it, renews it, and dunning is theirs.
 *   METERED (only)        → nothing to charge up front, so checkout runs in
 *                           `setup` mode: we just capture a payment method.
 *                           The usage itself is invoiced monthly at settlement,
 *                           from OUR call ledger.
 *
 * Either way the outcome is the same row: an active `brain_subscription`, which
 * is what grants the buyer access. Access is OUR record, not Stripe's — a
 * Stripe outage must not lock a paying buyer out of a brain they bought.
 */

export const BrainSubscription = Type.Object({
    ...BaseModelSchema,
    brainId: ApId,
    sellerProjectId: ApId,
    buyerProjectId: ApId,
    active: Type.Boolean(),
    canceledAt: Nullable(Type.String()),
    /** Present only when the brain has a monthly fee. Metered-only has no sub. */
    stripeSubscriptionId: Nullable(Type.String()),
})
export type BrainSubscription = Static<typeof BrainSubscription>

export const CreateBrainCheckoutRequest = Type.Object({
    /** Where to send the buyer back to after Stripe. */
    successPath: Type.Optional(Type.String()),
    cancelPath: Type.Optional(Type.String()),
})
export type CreateBrainCheckoutRequest = Static<typeof CreateBrainCheckoutRequest>

export const BrainCheckoutResponse = Type.Object({
    /** Stripe-hosted checkout URL. Null when the brain is free (nothing to buy). */
    checkoutUrl: Nullable(Type.String()),
    /** True when the buyer already had access and no checkout was needed. */
    alreadyEntitled: Type.Boolean(),
})
export type BrainCheckoutResponse = Static<typeof BrainCheckoutResponse>

/** Stripe checkout metadata tag — how the webhook knows this session is a brain purchase. */
export const BRAIN_PURCHASE_CHECKOUT_TYPE = 'brain-purchase'

export enum BrainChargeStatus {
    PENDING = 'PENDING',
    PAID = 'PAID',
    FAILED = 'FAILED',
    /** Nothing owed this period (e.g. all usage was inside a free brain). */
    SKIPPED = 'SKIPPED',
}

/**
 * What a BUYER owes for a period's metered brain usage — the mirror image of
 * `payout`. Both are derived from the same ledger, which is what makes the
 * books balance: we never pay a seller for a call we didn't bill a buyer for.
 */
export const BrainCharge = Type.Object({
    ...BaseModelSchema,
    buyerProjectId: ApId,
    periodStart: Type.String(),
    periodEnd: Type.String(),
    grossCents: Type.Number(),
    currency: Type.String(),
    status: Type.Enum(BrainChargeStatus),
    stripeInvoiceId: Nullable(Type.String()),
    failureReason: Nullable(Type.String()),
    lineItems: Type.Array(Type.Object({
        brainId: ApId,
        brainExternalId: Type.String(),
        calls: Type.Number(),
        grossCents: Type.Number(),
    })),
})
export type BrainCharge = Static<typeof BrainCharge>

/** A buyer's view of what they're subscribed to and what they've been charged. */
export const BuyerPurchasesResponse = Type.Object({
    subscriptions: Type.Array(Type.Object({
        brainId: ApId,
        brainExternalId: Type.String(),
        brainName: Type.String(),
        active: Type.Boolean(),
        stripeSubscriptionId: Nullable(Type.String()),
    })),
    charges: Type.Array(BrainCharge),
    /** Usage accrued this period that hasn't been invoiced yet. */
    currentPeriodOwedCents: Type.Number(),
    currency: Type.String(),
})
export type BuyerPurchasesResponse = Static<typeof BuyerPurchasesResponse>
