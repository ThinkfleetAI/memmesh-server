import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * PointsCampaign — Phase 4 of Rewards.
 *
 * Time-bounded earn modifiers layered on top of base config +
 * RewardsTier.pointsMultiplier. "2x points this weekend", "100 bonus
 * points on every coffee order in March", "Triple points until
 * inventory clears" — operator-defined promotions on points earn
 * rate without touching the global rate.
 *
 * Application order at spend time:
 *   1. basePoints = spendAmount * config.pointsPerCurrencyUnit
 *   2. afterTier = basePoints * tier.pointsMultiplier (if any)
 *   3. afterCampaign = afterTier * campaign.multiplier + campaign.bonusPoints
 *
 * Only the single highest-priority applicable campaign is applied
 * (no stacking) — keeps the math predictable for both operators and
 * customer-facing copy ("2x this weekend!" vs ambiguous compounding).
 */

/**
 * Conditions a spend event must satisfy to qualify for a campaign.
 * Empty / all-null = applies to every spend in the window.
 */
export const PointsCampaignConditions = Type.Object({
    /** Minimum spend amount in config.currency. null = no floor. */
    minSpendAmount: Nullable(Type.Number({ minimum: 0 })),
    /** Maximum spend amount in config.currency. null = no ceiling. */
    maxSpendAmount: Nullable(Type.Number({ minimum: 0 })),
    /** When set, the spend's `metadata.source` must match one of these
     *  (e.g. ['shopify', 'square']) — lets operators run a campaign
     *  only on online orders, only on POS, etc. null = any source. */
    spendSources: Nullable(Type.Array(Type.String({ maxLength: 64 }), { maxItems: 16 })),
    /** When set, the contact's current tierId must be in this list.
     *  null = applies regardless of tier. Useful for tier-targeted
     *  promotions ("Gold members get 3x this weekend"). */
    tierIds: Nullable(Type.Array(ApId, { maxItems: 32 })),
})
export type PointsCampaignConditions = Static<typeof PointsCampaignConditions>

export const PointsCampaign = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String({ minLength: 1, maxLength: 120 }),
    /** Optional operator-facing notes — does NOT surface to customers. */
    description: Nullable(Type.String({ maxLength: 1000 })),
    /** When false, the campaign is dormant — operators can prep ahead
     *  of a launch and enable on demand. */
    enabled: Type.Boolean(),
    /** Inclusive lower bound — campaign starts firing at this ISO
     *  timestamp. */
    startsAt: Type.String({ format: 'date-time' }),
    /** Exclusive upper bound. null = open-ended (campaign runs until
     *  manually disabled). */
    endsAt: Nullable(Type.String({ format: 'date-time' })),
    /** Multiplier applied to (basePoints * tierMultiplier). 1.0 = no
     *  multiplier (use this when the campaign only adds bonus points).
     *  2.0 = double. Capped at 100x to keep accidental zeros from
     *  blowing up the ledger. */
    multiplier: Type.Number({ minimum: 0, maximum: 100 }),
    /** Flat points added on top of the multiplied total. Lets operators
     *  do "+50 bonus points on every order" without a multiplier shift. */
    bonusPoints: Type.Number({ minimum: 0, maximum: 100000 }),
    /** Tie-breaker when multiple campaigns are active. Highest priority
     *  wins; ties broken by most recent createdAt. Default 0. */
    priority: Type.Number({ minimum: 0, maximum: 1000 }),
    conditions: PointsCampaignConditions,
})
export type PointsCampaign = Static<typeof PointsCampaign>

export const CreatePointsCampaignRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 120 }),
    description: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
    enabled: Type.Optional(Type.Boolean()),
    startsAt: Type.String({ format: 'date-time' }),
    endsAt: Type.Optional(Nullable(Type.String({ format: 'date-time' }))),
    multiplier: Type.Optional(Type.Number({ minimum: 0, maximum: 100 })),
    bonusPoints: Type.Optional(Type.Number({ minimum: 0, maximum: 100000 })),
    priority: Type.Optional(Type.Number({ minimum: 0, maximum: 1000 })),
    conditions: Type.Optional(Type.Partial(PointsCampaignConditions)),
})
export type CreatePointsCampaignRequest = Static<typeof CreatePointsCampaignRequest>

export const UpdatePointsCampaignRequest = Type.Partial(CreatePointsCampaignRequest)
export type UpdatePointsCampaignRequest = Static<typeof UpdatePointsCampaignRequest>
