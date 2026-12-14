import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Contact streaks — Phase 4 of Rewards.
 *
 * Tracks consecutive weeks (v1) of qualifying spend per contact.
 * Lattice already extracts recurring-purchase patterns; this surfaces
 * the streak concept explicitly so operators can reward milestones
 * ("5 weeks in a row earns 2x points") without writing a custom flow.
 *
 * Lifecycle:
 *   - On every spend event, pointsService.recordSpend calls
 *     contactStreakService.onSpend(contactId, occurredAt).
 *   - Service computes the ISO week key (YYYY-Www) from occurredAt
 *     and compares to the stored lastWeekKey:
 *       same week              → no-op (idempotent within the week)
 *       last week              → currentStreak += 1
 *       earlier than last week → STREAK_BROKEN + reset to 1
 *   - When currentStreak crosses a milestone (3, 5, 10, 25 by
 *     default), STREAK_MILESTONE fires. Engagement rules with
 *     triggerConfig.eventType='streak_milestone' pick that up and
 *     award the operator-defined reward (bonus points, free item,
 *     etc.).
 *
 * Why no daily decay worker:
 *   - A streak only "matters" when the customer comes back. If they
 *     never return, no event needs to fire. The next spend (whenever
 *     it arrives) detects the break and resets.
 *   - Operators wanting a "you broke your streak — come back!" winback
 *     should use Lattice's PATTERN_BREAK signal, which already handles
 *     the time-aware "they should have bought by now" cadence.
 *
 * Multiplier integration:
 *   - v1 doesn't auto-modify the points multiplier. Operators wanting
 *     "2x at 5-week streak" wire an engagement rule on
 *     STREAK_MILESTONE that awards bonus points directly.
 *   - PointsCampaign can also condition on tier; future versions
 *     could add a streak filter.
 */

export enum ContactStreakKind {
    /** Consecutive ISO weeks. Most common loyalty cadence. */
    WEEKLY = 'weekly',
}

/** Default milestone breakpoints. Engagement rules can also condition
 *  on streakLength in eventData for custom thresholds. */
export const DEFAULT_STREAK_MILESTONES = [3, 5, 10, 25, 52]

export const ContactStreak = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    contactId: ApId,
    kind: Type.Enum(ContactStreakKind),
    /** Current consecutive periods. Resets to 1 on a new spend after
     *  a gap. */
    currentStreak: Type.Number({ minimum: 0 }),
    /** Lifetime max. Sticks even after breaks for super-fan tracking. */
    longestStreak: Type.Number({ minimum: 0 }),
    /** Period key of the last qualifying spend — for WEEKLY this is
     *  ISO week format `YYYY-Www`. */
    lastPeriodKey: Nullable(Type.String()),
    /** ISO timestamp of the last qualifying spend. */
    lastSpendAt: Nullable(Type.String()),
    /** ISO timestamp the streak last broke. null when never broken. */
    lastBrokenAt: Nullable(Type.String()),
})
export type ContactStreak = Static<typeof ContactStreak>

// ─── Contact event payloads ────────────────────────────────────────

/**
 * Carried on `agent_contact_event.eventData` when
 * `eventType='streak_milestone'`. Engagement rule templates hydrate
 * `{{ eventData.streakLength }}` / `{{ eventData.milestone }}`.
 */
export const StreakMilestoneEventData = Type.Object({
    kind: Type.Enum(ContactStreakKind),
    /** The milestone that triggered this event (e.g. 5, 10). Matches
     *  the contact's currentStreak at the moment of the spend. */
    milestone: Type.Number({ minimum: 1 }),
    /** Same value as `milestone` — kept as a distinct field so future
     *  versions can fire on every-Nth-week without re-naming. */
    streakLength: Type.Number({ minimum: 1 }),
    /** Previous longest streak before this firing, so engagement-rule
     *  templates can branch on "new personal best!" vs. "matching your
     *  old streak". */
    previousLongest: Type.Number({ minimum: 0 }),
})
export type StreakMilestoneEventData = Static<typeof StreakMilestoneEventData>

/**
 * Carried on `agent_contact_event.eventData` when
 * `eventType='streak_broken'`. Engagement rules use this for
 * "we miss you — come back to keep your streak alive!" copy.
 */
export const StreakBrokenEventData = Type.Object({
    kind: Type.Enum(ContactStreakKind),
    /** The streak length that just ended. */
    brokenStreakLength: Type.Number({ minimum: 1 }),
    /** Lifetime longest — engagement rules can branch ("you broke a
     *  new record!" / "your old record still stands"). */
    longestStreak: Type.Number({ minimum: 0 }),
    /** Whether this break ended the contact's personal best. */
    wasPersonalBest: Type.Boolean(),
})
export type StreakBrokenEventData = Static<typeof StreakBrokenEventData>
