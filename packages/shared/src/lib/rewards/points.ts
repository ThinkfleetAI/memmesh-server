import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Points ledger — Phase 2 of Rewards.
 *
 * Append-only transaction log. A contact's current balance is the sum
 * of all `amount` rows for that contact (positive = earned, negative
 * = redeemed). We maintain a materialized `PointsBalance` row alongside
 * for query perf, but the ledger remains the source of truth — balance
 * can be rebuilt deterministically from the transaction history.
 *
 * Why a ledger and not just a balance column on Contact:
 *   - Audit: operators (and Lattice) need "where did these points come
 *     from?" — review submission? purchase? engagement bonus?
 *   - Reversal: refunded purchases negate the points award without
 *     fudging the balance arithmetic
 *   - Cross-tool source attribution: Reviews, Engagement Rules,
 *     Lattice, manual operator awards all show up with their own
 *     source type
 *   - Tier changes are computed at write time (compare new balance
 *     to thresholds), avoiding the race that would happen with a
 *     mutating column
 */

export enum PointsTransactionSource {
    /** Spend → points conversion (POS / e-commerce / webhook intake). */
    SPEND = 'spend',
    /** Operator-driven manual award. */
    MANUAL = 'manual',
    /** Review submission triggered the award. */
    REVIEW = 'review',
    /** Engagement rule's AWARD_POINTS action fired. */
    ENGAGEMENT_RULE = 'engagement_rule',
    /** Customer redeemed points for a Promotion code. */
    PROMOTION_REDEMPTION = 'promotion_redemption',
    /** Customer redeemed points for a RewardsCatalog item (free coffee,
     *  branded merch, etc.). Distinct from PROMOTION_REDEMPTION because
     *  there's no code; the operator fulfills externally. */
    CATALOG_REDEMPTION = 'catalog_redemption',
    /** Tier-promotion bonus (operator can configure a one-time grant on
     *  hitting a new tier). */
    TIER_BONUS = 'tier_bonus',
    /** Refund / reversal of a prior award. */
    REVERSAL = 'reversal',
    /** Catch-all for adapter integrations (Smile, Yotpo) — the real
     *  source lives on `metadata.externalSource`. */
    EXTERNAL_SYNC = 'external_sync',
}

export const PointsTransaction = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    contactId: ApId,
    /** Positive for awards, negative for redemptions. Stored as int —
     *  fractional points are not supported in v1. */
    amount: Type.Number(),
    source: Type.Enum(PointsTransactionSource),
    /** Optional FK back to whatever produced this transaction.
     *  For SPEND: the spend event id. For ENGAGEMENT_RULE: rule id.
     *  For PROMOTION_REDEMPTION: promotion id. For REVERSAL: the id of
     *  the original transaction being reversed. */
    sourceRefId: Nullable(Type.String()),
    /** Operator-readable note. UI surfaces this on the contact's points
     *  history page. */
    description: Nullable(Type.String({ maxLength: 280 })),
    /** Currency-denominated value of the spend that produced these points,
     *  when applicable. Lets reports compute "points awarded per dollar". */
    spendAmount: Nullable(Type.Number()),
    spendCurrency: Nullable(Type.String({ minLength: 3, maxLength: 3 })),
    metadata: Nullable(Type.Unknown()),
})
export type PointsTransaction = Static<typeof PointsTransaction>

/**
 * Materialized current balance per contact. Kept in sync by the points
 * service whenever a transaction is written. Lets the UI render
 * "Sarah Chen — 250 points" without summing the full ledger.
 *
 * `lifetimeEarned` is everything the contact has ever earned (positive
 * transactions only) — drives tier calculations that sometimes use
 * lifetime instead of current balance.
 */
export const PointsBalance = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    contactId: ApId,
    currentBalance: Type.Number(),
    lifetimeEarned: Type.Number(),
    lifetimeRedeemed: Type.Number(),
    /** FK to the contact's current RewardsTier id, or null if no tiers
     *  configured / contact below the lowest threshold. */
    currentTierId: Nullable(Type.String()),
    /** When the current tier was last set (lets the UI render "Gold
     *  member since 2026-04-12"). */
    tierSince: Nullable(Type.String()),
})
export type PointsBalance = Static<typeof PointsBalance>

// ─── Awards / redemptions API shapes ────────────────────────────────

export const AwardPointsRequest = Type.Object({
    contactId: Type.String(),
    amount: Type.Number({ minimum: 1 }),
    source: Type.Enum(PointsTransactionSource),
    sourceRefId: Type.Optional(Type.String()),
    description: Type.Optional(Type.String({ maxLength: 280 })),
    spendAmount: Type.Optional(Type.Number({ minimum: 0 })),
    spendCurrency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
    metadata: Type.Optional(Type.Unknown()),
})
export type AwardPointsRequest = Static<typeof AwardPointsRequest>

export const RedeemPointsRequest = Type.Object({
    contactId: Type.String(),
    /** Positive amount to deduct (service handles the sign flip). */
    amount: Type.Number({ minimum: 1 }),
    source: Type.Enum(PointsTransactionSource),
    sourceRefId: Type.Optional(Type.String()),
    description: Type.Optional(Type.String({ maxLength: 280 })),
    metadata: Type.Optional(Type.Unknown()),
})
export type RedeemPointsRequest = Static<typeof RedeemPointsRequest>

// ─── Spend intake (the webhook + integrations call this) ────────────

export const SpendIntakeRequest = Type.Object({
    /** At least one identifier required so the service can resolve the
     *  contact. `contactId` is most direct; `email`/`phone`/`externalId`
     *  use the same lookup pattern as the contact-lookup endpoint. */
    contactId: Type.Optional(Type.String()),
    email: Type.Optional(Type.String()),
    phone: Type.Optional(Type.String()),
    externalId: Type.Optional(Type.Object({
        systemKey: Type.String({ minLength: 1 }),
        value: Type.String({ minLength: 1 }),
    })),
    /** Spend amount in the project's currency. Service applies the
     *  configured pointsPerCurrencyUnit to compute the award. */
    amount: Type.Number({ minimum: 0 }),
    currency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
    /** External system's order/transaction id — recorded on the
     *  PointsTransaction for audit. Idempotency: a second intake with
     *  the same externalOrderId is a no-op. */
    externalOrderId: Type.Optional(Type.String({ maxLength: 256 })),
    /** Free-form attribution. UI shows this on the contact's points
     *  history. */
    description: Type.Optional(Type.String({ maxLength: 280 })),
    /** When the spend actually occurred (for backfills). Defaults to now. */
    occurredAt: Type.Optional(Type.String()),
    /** Carries any extra context (line items, promo applied, etc.) for
     *  Lattice + analytics. */
    metadata: Type.Optional(Type.Unknown()),
})
export type SpendIntakeRequest = Static<typeof SpendIntakeRequest>

export const SpendIntakeResponse = Type.Object({
    contactId: Type.String(),
    pointsAwarded: Type.Number(),
    transactionId: Type.String(),
    newBalance: Type.Number(),
    /** Only set when this intake caused a tier boundary crossing. */
    tierChange: Type.Optional(Type.Object({
        previousTierId: Nullable(Type.String()),
        newTierId: Nullable(Type.String()),
        direction: Type.Union([Type.Literal('promoted'), Type.Literal('demoted')]),
    })),
    /** True when the externalOrderId was already processed and we
     *  returned the prior result instead of double-awarding. */
    alreadyProcessed: Type.Boolean(),
})
export type SpendIntakeResponse = Static<typeof SpendIntakeResponse>

// ─── Tier-changed event payload ─────────────────────────────────────

export const TierChangedEventData = Type.Object({
    previousTierId: Nullable(Type.String()),
    previousTierName: Nullable(Type.String()),
    newTierId: Nullable(Type.String()),
    newTierName: Nullable(Type.String()),
    direction: Type.Union([Type.Literal('promoted'), Type.Literal('demoted')]),
    triggeringTransactionId: Type.String(),
    balanceAtChange: Type.Number(),
})
export type TierChangedEventData = Static<typeof TierChangedEventData>
