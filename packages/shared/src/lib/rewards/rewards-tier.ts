import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * RewardsTier — Phase 2 of Rewards.
 *
 * Per-project, fully operator-configurable. No hardcoded Bronze/Silver/
 * Gold ladder — operators name their own tiers, set thresholds, and
 * attach perks. Unconfigured projects have zero tiers and points are
 * still tracked, just without tier-aware behavior.
 *
 * Threshold semantics:
 *   - The tier with the LARGEST `threshold` <= contact's balance wins
 *   - Tiers are evaluated against either currentBalance or
 *     lifetimeEarned depending on RewardsConfig.tierMethod
 *   - Sortable rank lets operators reorder visually without renumbering
 *     thresholds (tiers ranked by threshold ASC at runtime)
 */

export const RewardsTierPerk = Type.Object({
    label: Type.String({ minLength: 1, maxLength: 120 }),
    description: Type.Optional(Type.String({ maxLength: 280 })),
})
export type RewardsTierPerk = Static<typeof RewardsTierPerk>

export const RewardsTier = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String({ minLength: 1, maxLength: 64 }),
    /** Lower bound for membership in this tier. Tier with the largest
     *  threshold <= contact balance is the contact's current tier. */
    threshold: Type.Number({ minimum: 0 }),
    /** Optional points earn multiplier for spend at this tier (1.0 =
     *  default, 2.0 = double points). Applied in the spend-intake
     *  pipeline when computing the award. */
    pointsMultiplier: Type.Number({ minimum: 0, maximum: 100 }),
    /** Operator-defined perks list — surfaced in the tier card UI and
     *  available to engagement-rule templates as `{tier.perks}`. */
    perks: Type.Array(RewardsTierPerk),
    /** Free-form display color (hex / tailwind class) for badges. */
    color: Nullable(Type.String({ maxLength: 32 })),
    /** Optional one-time bonus granted on tier promotion. Logged as
     *  a PointsTransaction with source=TIER_BONUS so it shows up in
     *  the contact's history. */
    promotionBonus: Type.Optional(Type.Number({ minimum: 0 })),
    /** Whether this tier is currently active. Inactive tiers are hidden
     *  from new tier-promotion calculations but existing members keep
     *  their tier (operators don't accidentally demote VIPs). */
    enabled: Type.Boolean(),
})
export type RewardsTier = Static<typeof RewardsTier>

export const CreateRewardsTierRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 64 }),
    threshold: Type.Number({ minimum: 0 }),
    pointsMultiplier: Type.Optional(Type.Number({ minimum: 0, maximum: 100 })),
    perks: Type.Optional(Type.Array(RewardsTierPerk)),
    color: Type.Optional(Type.String({ maxLength: 32 })),
    promotionBonus: Type.Optional(Type.Number({ minimum: 0 })),
    enabled: Type.Optional(Type.Boolean()),
})
export type CreateRewardsTierRequest = Static<typeof CreateRewardsTierRequest>

export const UpdateRewardsTierRequest = Type.Partial(CreateRewardsTierRequest)
export type UpdateRewardsTierRequest = Static<typeof UpdateRewardsTierRequest>

// ─── Project-level rewards config ───────────────────────────────────

export enum TierComputationMethod {
    /** Use currentBalance (points minus redemptions) — tier can drop
     *  when a customer spends down their balance. Common for "membership"
     *  flavored programs. */
    CURRENT_BALANCE = 'current_balance',
    /** Use lifetimeEarned (points awarded over all time, ignoring
     *  redemptions) — tier never drops once earned. Common for
     *  "achievement" flavored programs (Starbucks Gold, etc.). */
    LIFETIME_EARNED = 'lifetime_earned',
}

export const RewardsConfig = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Master switch — disables all rewards machinery for this project
     *  without deleting the data. Intake endpoints return 200 with
     *  pointsAwarded=0 when off. */
    enabled: Type.Boolean(),
    /** Points earned per unit of spend currency. Default 1 (= 1 point
     *  per $1). Operator can set 0.5 (50 cents per point) or 10 (10
     *  points per $1) etc. */
    pointsPerCurrencyUnit: Type.Number({ minimum: 0, maximum: 1000 }),
    /** Currency the conversion is denominated in. Spend events with a
     *  different currency log a warning and skip — Phase 2 doesn't ship
     *  multi-currency conversion (Phase 3 may add FX support). */
    currency: Type.String({ minLength: 3, maxLength: 3 }),
    tierMethod: Type.Enum(TierComputationMethod),
    /** Global default points-per-review. When null, reviews don't mint
     *  points. */
    pointsPerReview: Nullable(Type.Number({ minimum: 0 })),
    /** Webhook secret operators paste into Shopify/Woo/etc. so the
     *  intake endpoint can verify signed payloads. Null = signature
     *  verification disabled (still works, less secure). */
    webhookSecret: Nullable(Type.String({ maxLength: 128 })),
    /** Referrals — Give-X-Get-Y program. When null/0, referrals are
     *  disabled (codes still mint but the reward path no-ops).
     *  Operators tune both sides independently. */
    referrerPointsAward: Type.Number({ minimum: 0, maximum: 1000000 }),
    refereePointsAward: Type.Number({ minimum: 0, maximum: 1000000 }),
    /** Hard cap on qualified referrals per code per rolling 30 days.
     *  null = unlimited. Anti-fraud guardrail for super-spreader codes. */
    maxReferralsPerCodePerMonth: Nullable(Type.Number({ minimum: 1, maximum: 10000 })),
})
export type RewardsConfig = Static<typeof RewardsConfig>

export const UpdateRewardsConfigRequest = Type.Partial(Type.Object({
    enabled: Type.Boolean(),
    pointsPerCurrencyUnit: Type.Number({ minimum: 0, maximum: 1000 }),
    currency: Type.String({ minLength: 3, maxLength: 3 }),
    tierMethod: Type.Enum(TierComputationMethod),
    pointsPerReview: Nullable(Type.Number({ minimum: 0 })),
    webhookSecret: Nullable(Type.String({ maxLength: 128 })),
    referrerPointsAward: Type.Number({ minimum: 0, maximum: 1000000 }),
    refereePointsAward: Type.Number({ minimum: 0, maximum: 1000000 }),
    maxReferralsPerCodePerMonth: Nullable(Type.Number({ minimum: 1, maximum: 10000 })),
}))
export type UpdateRewardsConfigRequest = Static<typeof UpdateRewardsConfigRequest>
