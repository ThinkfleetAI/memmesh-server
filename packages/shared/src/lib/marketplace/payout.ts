import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * A settlement: one period's earnings for one seller, and the Stripe transfer
 * that paid it (runbook §13.5, MR-14).
 *
 * This table is the audit trail for money. Every payout row records the gross
 * the brains earned, the platform's cut, and the net actually transferred — so
 * a seller (or an auditor, or a support ticket) can always reconstruct why a
 * number was what it was, without replaying Lago or Stripe.
 */

export enum PayoutStatus {
    /** Computed and owed, but not yet sent to Stripe. */
    PENDING = 'PENDING',
    /** Stripe accepted the transfer. */
    PAID = 'PAID',
    /** Stripe rejected it; `failureReason` says why. Safe to retry. */
    FAILED = 'FAILED',
    /** Below the min-payout threshold — rolled into the seller's pending balance. */
    CARRIED_FORWARD = 'CARRIED_FORWARD',
}

export const Payout = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    /** Settlement period, inclusive of start, exclusive of end (ISO dates). */
    periodStart: Type.String(),
    periodEnd: Type.String(),
    grossCents: Type.Number(),
    platformFeeCents: Type.Number(),
    /** Inference the platform fronted so this seller's PAID brains never went dark. */
    inferenceCostCents: Type.Number(),
    netCents: Type.Number(),
    /** The take rate actually applied, snapshotted — settings change over time. */
    takeRateBps: Type.Number(),
    currency: Type.String(),
    status: Type.Enum(PayoutStatus),
    stripeTransferId: Nullable(Type.String()),
    failureReason: Nullable(Type.String()),
    /** Per-brain breakdown, so a seller can see which brain earned what. */
    lineItems: Type.Array(Type.Object({
        brainId: ApId,
        brainExternalId: Type.String(),
        calls: Type.Number(),
        subscriptions: Type.Number(),
        grossCents: Type.Number(),
    })),
})
export type Payout = Static<typeof Payout>

/** The seller's earnings dashboard. */
export const SellerEarningsResponse = Type.Object({
    pendingBalanceCents: Type.Number(),
    lifetimePaidCents: Type.Number(),
    currency: Type.String(),
    /** Revenue accrued in the current, not-yet-settled period. */
    currentPeriodGrossCents: Type.Number(),
    payouts: Type.Array(Payout),
})
export type SellerEarningsResponse = Static<typeof SellerEarningsResponse>
