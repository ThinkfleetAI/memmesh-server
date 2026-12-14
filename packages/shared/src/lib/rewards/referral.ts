import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Referrals — Phase 4 of Rewards.
 *
 * Native Give-X-Get-Y referral program. Each contact gets a single
 * stable, human-readable `ReferralCode` (e.g. `JANE2026`). The
 * customer shares it; a friend signs up using it; both parties get
 * configurable point rewards once the referral qualifies (typically
 * the friend's first paid order).
 *
 * Lifecycle:
 *   pending    → ReferralEvent created at signup time. No points yet.
 *                Operator-set qualification rule keeps anti-fraud
 *                hands on the wheel.
 *   qualified  → operator (or auto-rule on first SPEND) marks the
 *                event qualified. Points fire on BOTH parties via
 *                the existing pointsService.award path; ContactEvents
 *                fire so Lattice + engagement rules see the signal.
 *   rewarded   → terminal state once points have landed (same
 *                transition; we record `rewardedAt` for audit).
 *
 * Anti-fraud guardrails (operator-tunable in RewardsConfig):
 *   - One referee per email/phone (a contact can't be referred twice).
 *   - One reward per referee — qualification is single-shot.
 *   - Self-referral blocked (referee.contactId != referrer.contactId).
 *   - Optional max referrals per referrer per month (cap).
 *
 * Why a stable code per contact (not per share):
 *   - Customers learn their code and reuse it across channels (DMs,
 *     in-person, bio link). One-time-use codes burn the social tail.
 *   - Attribution is on the referee's signup payload (or click-time
 *     cookie), not the code's lifetime — so reusable codes don't
 *     leak rewards to anonymous re-clicks.
 */

export enum ReferralStatus {
    PENDING = 'pending',
    QUALIFIED = 'qualified',
    REWARDED = 'rewarded',
    /** Operator-rejected (e.g. flagged as fraud). No points awarded;
     *  remains in the ledger for audit. */
    REJECTED = 'rejected',
}

export const ReferralCode = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    contactId: ApId,
    /** Public-facing code shared with friends. Auto-minted from the
     *  contact's first name + a 3-char random suffix when null at
     *  contact-event time. Operators can manually rotate via the
     *  admin UI. */
    code: Type.String({ minLength: 4, maxLength: 32 }),
    enabled: Type.Boolean(),
    /** Optional cap — soft (warning) when exceeded; hard cap lives on
     *  RewardsConfig.maxReferralsPerCodePerMonth. */
    totalReferrals: Type.Number({ minimum: 0 }),
    qualifiedReferrals: Type.Number({ minimum: 0 }),
})
export type ReferralCode = Static<typeof ReferralCode>

export const ReferralEvent = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** FK to the ReferralCode that was used. */
    referralCodeId: ApId,
    /** Denormalized for query speed — same as the code's contactId
     *  but indexed for "list referrals BY contact" lookups. */
    referrerContactId: ApId,
    /** The new contact who signed up via the code. */
    refereeContactId: ApId,
    status: Type.Enum(ReferralStatus),
    /** Points awarded to the referrer on qualification. Recorded for
     *  audit even after the points_transaction lands so the timeline
     *  carries the source attribution. */
    referrerPointsAwarded: Type.Number({ minimum: 0 }),
    refereePointsAwarded: Type.Number({ minimum: 0 }),
    /** When qualification happened. Null while pending. */
    qualifiedAt: Nullable(Type.String()),
    rewardedAt: Nullable(Type.String()),
    /** Optional note from the operator (e.g. "manually qualified —
     *  customer reached out about offline referral"). */
    note: Nullable(Type.String({ maxLength: 280 })),
    /** Free-form attribution carried from the signup payload (utm
     *  source / landing page / share channel). */
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type ReferralEvent = Static<typeof ReferralEvent>

// ─── Request / response shapes ─────────────────────────────────────

export const GetOrMintReferralCodeRequest = Type.Object({
    contactId: ApId,
})
export type GetOrMintReferralCodeRequest = Static<typeof GetOrMintReferralCodeRequest>

export const RecordReferralRequest = Type.Object({
    /** The code the referee used at signup. */
    code: Type.String({ minLength: 4, maxLength: 32 }),
    refereeContactId: ApId,
    /** Optional attribution context. */
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type RecordReferralRequest = Static<typeof RecordReferralRequest>

export const QualifyReferralRequest = Type.Object({
    /** Operator note (audit trail). */
    note: Type.Optional(Type.String({ maxLength: 280 })),
})
export type QualifyReferralRequest = Static<typeof QualifyReferralRequest>

export const ListReferralEventsRequest = Type.Object({
    /** Filter by status. When omitted, returns all statuses. */
    status: Type.Optional(Type.Enum(ReferralStatus)),
    /** Filter by referrer (lets operators inspect a single super-fan). */
    referrerContactId: Type.Optional(ApId),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    offset: Type.Optional(Type.Number({ minimum: 0 })),
})
export type ListReferralEventsRequest = Static<typeof ListReferralEventsRequest>

// ─── Contact event payloads ────────────────────────────────────────

/**
 * Carried on `agent_contact_event.eventData` when
 * `eventType='referral_signup'` (on the refereeContactId) and
 * `eventType='referral_qualified'` (on BOTH contacts when the
 * referral qualifies). Engagement rules read `{{ eventData.code }}`
 * or `{{ eventData.referrerName }}` for templated celebration copy.
 */
export const ReferralEventData = Type.Object({
    /** ReferralEvent id (FK to track the lifecycle). */
    referralEventId: ApId,
    /** The shared code used. */
    code: Type.String(),
    referrerContactId: ApId,
    refereeContactId: ApId,
    /** Resolved by the service at event-emit time so templates don't
     *  have to round-trip back to the contact entity. */
    referrerName: Type.Optional(Nullable(Type.String())),
    refereeName: Type.Optional(Nullable(Type.String())),
    /** Points awarded on this specific firing (referrer or referee
     *  depending on which contact the event is on). 0 for SIGNUP. */
    pointsAwarded: Type.Number({ minimum: 0 }),
    status: Type.Enum(ReferralStatus),
})
export type ReferralEventData = Static<typeof ReferralEventData>
