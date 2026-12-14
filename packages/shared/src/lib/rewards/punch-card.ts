import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * PunchCard — Phase 4 of Rewards.
 *
 * "Buy N, get 1 free" loyalty mechanic — operator defines the card
 * (total punches, qualifying spend threshold, optional source filter),
 * the points service auto-adds a punch on every qualifying spend, and
 * we emit PUNCH_CARD_COMPLETED when the contact reaches N.
 *
 * Reward fulfillment intentionally rides on the existing
 * engagement-rule machinery rather than baking a parallel reward
 * pipeline — operators wire a rule on triggerConfig.eventType =
 * 'punch_card_completed' and choose what fires (mint a Promotion,
 * award points, send an SMS with a code, etc.). Keeps the punch
 * card service narrow and reuses delivery + sender + opt-out
 * infrastructure.
 *
 * Why a separate entity instead of a Promotion subtype:
 *   - Cards have per-contact PROGRESS (point in a sequence), not a
 *     simple "claimed yes/no" gate.
 *   - Auto-incrementing on spend wires through pointsService.recordSpend
 *     where Promotion redemption flows through the redirect endpoint.
 *   - "Reset on claim" semantics keep customers re-engaging vs. a
 *     one-shot Promotion code.
 */

export const PunchCard = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String({ minLength: 1, maxLength: 120 }),
    /** Customer-facing description. Surfaces on the landing-page
     *  STAMP_CARD block once it's wired to PunchCard. */
    description: Nullable(Type.String({ maxLength: 1000 })),
    enabled: Type.Boolean(),
    /** Total punches required to complete the card (e.g. 5 = "buy 5,
     *  get the 6th free"). */
    totalPunches: Type.Number({ minimum: 2, maximum: 50 }),
    /** Customer-facing copy for the reward ("Free coffee", "$10 off
     *  any pizza"). Engagement rule templates can hydrate against
     *  {{ eventData.rewardLabel }}. */
    rewardLabel: Type.String({ minLength: 1, maxLength: 120 }),
    /** Minimum spend amount that qualifies for a punch. null = any
     *  positive spend qualifies. */
    minSpendPerPunch: Nullable(Type.Number({ minimum: 0 })),
    /** When set, only spends whose metadata.source matches one of
     *  these qualify (lets operators run a Shopify-only or Square-
     *  only punch card). null = any source. */
    spendSourceFilter: Nullable(Type.Array(Type.String({ maxLength: 64 }), { maxItems: 16 })),
    /** True = counter resets to 0 after claim (the card "completes"
     *  and starts over). False = counter keeps incrementing past
     *  totalPunches so claim-tracking shows cumulative progress. */
    resetOnClaim: Type.Boolean(),
    /** Optional thumbnail for customer-facing surfaces. */
    imageUrl: Nullable(Type.String({ maxLength: 500 })),
})
export type PunchCard = Static<typeof PunchCard>

export const PunchCardProgress = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    punchCardId: ApId,
    contactId: ApId,
    /** Current punches in the active card. Resets to 0 on claim when
     *  PunchCard.resetOnClaim is true. */
    punchCount: Type.Number({ minimum: 0 }),
    /** Total times this contact has completed the card. Lets operators
     *  see super-fans across resets. */
    lifetimeClaims: Type.Number({ minimum: 0 }),
    lastPunchAt: Nullable(Type.String()),
    lastClaimedAt: Nullable(Type.String()),
})
export type PunchCardProgress = Static<typeof PunchCardProgress>

// ─── Request / response shapes ─────────────────────────────────────

export const CreatePunchCardRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 120 }),
    description: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
    enabled: Type.Optional(Type.Boolean()),
    totalPunches: Type.Number({ minimum: 2, maximum: 50 }),
    rewardLabel: Type.String({ minLength: 1, maxLength: 120 }),
    minSpendPerPunch: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    spendSourceFilter: Type.Optional(Nullable(Type.Array(Type.String({ maxLength: 64 }), { maxItems: 16 }))),
    resetOnClaim: Type.Optional(Type.Boolean()),
    imageUrl: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
})
export type CreatePunchCardRequest = Static<typeof CreatePunchCardRequest>

export const UpdatePunchCardRequest = Type.Partial(CreatePunchCardRequest)
export type UpdatePunchCardRequest = Static<typeof UpdatePunchCardRequest>

export const AddPunchRequest = Type.Object({
    contactId: ApId,
    /** Optional source reference (e.g. PointsTransaction id) so the
     *  punch can be de-duped against a single spend event. */
    sourceRefId: Type.Optional(Type.String({ maxLength: 256 })),
    /** Optional note (operator-driven manual punches). */
    note: Type.Optional(Type.String({ maxLength: 280 })),
})
export type AddPunchRequest = Static<typeof AddPunchRequest>

export const ClaimPunchCardRequest = Type.Object({
    contactId: ApId,
    /** Operator note for audit. */
    note: Type.Optional(Type.String({ maxLength: 280 })),
})
export type ClaimPunchCardRequest = Static<typeof ClaimPunchCardRequest>

// ─── Contact event payload ─────────────────────────────────────────

/**
 * Carried on `agent_contact_event.eventData` when
 * `eventType='punch_card_completed'`. Engagement rules read
 * `{{ eventData.rewardLabel }}` + `{{ eventData.punchCardName }}`
 * to template the fulfillment message.
 */
export const PunchCardCompletedEventData = Type.Object({
    punchCardId: ApId,
    punchCardName: Type.String(),
    rewardLabel: Type.String(),
    /** Total claims (cumulative) — engagement rules can branch on
     *  this (different copy for first-ever claim vs. repeat). */
    lifetimeClaims: Type.Number({ minimum: 1 }),
    /** When `resetOnClaim` is false, this is the punchCount at the
     *  moment of completion (always >= totalPunches). */
    punchCount: Type.Number({ minimum: 0 }),
    totalPunches: Type.Number({ minimum: 1 }),
})
export type PunchCardCompletedEventData = Static<typeof PunchCardCompletedEventData>
