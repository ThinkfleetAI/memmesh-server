import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * A seller's Stripe Connect (Express) account — the wallet a brain's earnings
 * are paid into (runbook §13.5, MR-14).
 *
 * We deliberately store almost nothing: Stripe owns onboarding, KYC, identity
 * and bank details (that's the point of Express). We keep the account id and a
 * cached copy of the three capability flags Stripe reports, so we can answer
 * "can this seller take money yet?" without a round trip on every page load.
 * Those flags are refreshed from the `account.updated` webhook — they are a
 * cache, never the source of truth.
 */

export enum SellerAccountStatus {
    /** Account created, seller hasn't finished Stripe's onboarding form. */
    ONBOARDING = 'ONBOARDING',
    /** Stripe says payouts are enabled — this seller can be paid. */
    ACTIVE = 'ACTIVE',
    /** Stripe wants more information (or has paused the account). */
    RESTRICTED = 'RESTRICTED',
}

export const SellerAccount = Type.Object({
    ...BaseModelSchema,
    /** The selling project. One seller account per project. */
    projectId: ApId,
    stripeAccountId: Type.String(),
    status: Type.Enum(SellerAccountStatus),
    /** Stripe's capability flags, cached from the last account.updated webhook. */
    chargesEnabled: Type.Boolean(),
    payoutsEnabled: Type.Boolean(),
    detailsSubmitted: Type.Boolean(),
    country: Nullable(Type.String()),
    /** Earnings accrued but not yet paid out (below the min-payout threshold). */
    pendingBalanceCents: Type.Number(),
    lifetimePaidCents: Type.Number(),
})
export type SellerAccount = Static<typeof SellerAccount>

/** What the seller UI needs: status + where to go next. */
export const SellerAccountStatusResponse = Type.Object({
    account: Nullable(SellerAccount),
    /** True when Stripe will actually pay this seller. Gate paid publishing on it. */
    canReceivePayouts: Type.Boolean(),
    /** Stripe-hosted onboarding URL — present whenever onboarding is incomplete. */
    onboardingUrl: Nullable(Type.String()),
})
export type SellerAccountStatusResponse = Static<typeof SellerAccountStatusResponse>
