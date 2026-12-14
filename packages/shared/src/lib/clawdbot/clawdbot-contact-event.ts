import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum ContactEventType {
    PURCHASE = 'purchase',
    CAMPAIGN_SENT = 'campaign_sent',
    CAMPAIGN_REDEEMED = 'campaign_redeemed',
    CAMPAIGN_IGNORED = 'campaign_ignored',
    INTERACTION = 'interaction',
    FEEDBACK = 'feedback',
    ENROLLMENT = 'enrollment',
    CUSTOM = 'custom',
    // Lattice emits this when a contact's behavior_pattern misses its
    // expected fire window. Payload shape lives on `eventData` — see
    // PatternBreakEventData in lib/lattice/. Engagement rules with
    // triggerConfig.eventType = 'pattern_break' fire automatically.
    PATTERN_BREAK = 'pattern_break',
    // Lattice's pre-emptive prediction layer emits this 1-5 days BEFORE
    // a predicted pattern break — gives engagement rules a chance to
    // intervene while the customer is still recoverable. Payload shape
    // lives on `eventData` — see PatternAtRiskEventData in lib/lattice/.
    // Engagement rules with triggerConfig.eventType='pattern_at_risk'
    // fire automatically (same path as pattern_break).
    PATTERN_AT_RISK = 'pattern_at_risk',
    // Recorded by the platform-served /c/:code redirect endpoint when a
    // customer clicks a winback link and the code validates against the
    // Promotion table. Closes the Lattice feedback loop: pattern → winback
    // sent → redeemed → next extraction. Payload shape lives on
    // `eventData` — see PromotionRedeemedEventData in lib/rewards/.
    PROMOTION_REDEEMED = 'promotion_redeemed',
    // Points ledger transactions surface as contact events so Lattice +
    // engagement rules can react to them like any other behavior signal.
    // POINTS_AWARDED carries { amount, source, source_ref_id, balance_after }
    // POINTS_REDEEMED carries the same shape with negative amount.
    POINTS_AWARDED = 'points_awarded',
    POINTS_REDEEMED = 'points_redeemed',
    // Fired when a contact crosses a tier boundary in either direction.
    // Engagement rules with triggerConfig.eventType='tier_changed' can
    // celebrate promotions or send winbacks on demotions. Payload shape
    // lives on `eventData` — see TierChangedEventData in lib/rewards/.
    TIER_CHANGED = 'tier_changed',
    // Recorded when a contact is referred by another contact via a
    // ReferralCode. Two events fire: REFERRAL_SIGNUP on the referee
    // (status=pending), and REFERRAL_QUALIFIED on both parties once
    // the referral qualifies (e.g. first paid order). Engagement rules
    // can trigger on either to celebrate or follow up.
    REFERRAL_SIGNUP = 'referral_signup',
    REFERRAL_QUALIFIED = 'referral_qualified',
    // Emitted when a contact's PunchCard progress increments. Carries
    // { punchCardId, punchCount, totalPunches, sourceRefId }.
    PUNCH_ADDED = 'punch_added',
    // Emitted when a contact completes a PunchCard (punchCount >=
    // totalPunches). Engagement rules with triggerConfig.eventType=
    // 'punch_card_completed' fire the reward (mint Promotion, send
    // SMS, etc.). Payload shape: see PunchCardCompletedEventData in
    // lib/rewards/punch-card.ts.
    PUNCH_CARD_COMPLETED = 'punch_card_completed',
    // Daily birthday worker emits this on a contact's birthday (month +
    // day match today's local date). Engagement rules with
    // triggerConfig.eventType='birthday_today' fire the reward
    // (mint Promotion, award points, send "Happy birthday!" SMS, etc.).
    // Payload: see BirthdayEventData in lib/rewards/birthday.ts.
    BIRTHDAY_TODAY = 'birthday_today',
    // Same shape as BIRTHDAY_TODAY but fires when customerSince matches
    // today's month + day. Engagement rules celebrate the customer
    // relationship anniversary independently of birthdays.
    ANNIVERSARY_TODAY = 'anniversary_today',
    // Fires when a contact's consecutive-week spend streak crosses a
    // milestone (3, 5, 10, 25, 52 by default). Engagement rules listen
    // on triggerConfig.eventType='streak_milestone' to award bonus
    // points / mint a Promotion / send a "5 weeks!" SMS, etc.
    // Payload: see StreakMilestoneEventData in lib/rewards/streak.ts.
    STREAK_MILESTONE = 'streak_milestone',
    // Fires when a contact ends a streak ≥ 2 by spending after a gap
    // longer than one period. Engagement rules use this for "we miss
    // you — keep your streak alive!" copy.
    // Payload: see StreakBrokenEventData in lib/rewards/streak.ts.
    STREAK_BROKEN = 'streak_broken',
}

export const ClawdbotContactEvent = Type.Object({
    ...BaseModelSchema,
    contactId: ApId,
    projectId: ApId,
    chatbotId: Nullable(Type.String()),
    eventType: Type.String({ minLength: 1, maxLength: 64 }),
    title: Type.String(),
    description: Nullable(Type.String()),
    eventData: Nullable(Type.Unknown()),
    occurredAt: Type.String(),
    source: Nullable(Type.String()),
    engagementRuleId: Nullable(Type.String()),
    engagementExecutionId: Nullable(Type.String()),
})
export type ClawdbotContactEvent = Static<typeof ClawdbotContactEvent>

export const CreateContactEventRequest = Type.Object({
    contactId: Type.String(),
    eventType: Type.String({ minLength: 1, maxLength: 64 }),
    title: Type.String({ minLength: 1 }),
    description: Type.Optional(Type.String()),
    eventData: Type.Optional(Type.Unknown()),
    occurredAt: Type.Optional(Type.String()),
    source: Type.Optional(Type.String()),
})
export type CreateContactEventRequest = Static<typeof CreateContactEventRequest>

export const ListContactEventsRequest = Type.Object({
    contactId: Type.Optional(Type.String()),
    eventType: Type.Optional(Type.String({ minLength: 1, maxLength: 64 })),
    since: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    offset: Type.Optional(Type.Number({ minimum: 0 })),
})
export type ListContactEventsRequest = Static<typeof ListContactEventsRequest>
