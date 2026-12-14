import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Birthday / anniversary events — Phase 4 of Rewards.
 *
 * Two new contact-event types fire from a daily worker that scans the
 * project's contacts and matches their `birthday` / `customerSince`
 * fields against today's month + day. Engagement rules listen on
 * `triggerConfig.eventType = 'birthday_today'` / `'anniversary_today'`
 * to mint a Promotion, award points, send a "Happy birthday!" SMS, etc.
 *
 * Year matching: month + day only. A contact born `1985-03-12` and a
 * contact born `2002-03-12` both fire on March 12. Cake-day mechanic.
 *
 * Idempotency: the worker checks for an existing event of the same
 * type for the same contact + calendar year before emitting. Re-runs
 * during the same day are safe.
 */

export const BirthdayEventData = Type.Object({
    /** Same shape as the contact's stored birthday / customerSince
     *  field — ISO date YYYY-MM-DD. */
    onDate: Type.String(),
    /** Contact's name at firing time, so the engagement rule template
     *  can hydrate `Happy birthday, {{ eventData.contactName }}!`
     *  without a round-trip to the contact entity. */
    contactName: Nullable(Type.String()),
    /** Computed turning age when the stored date includes a year.
     *  null when only month + day are known. */
    turningAge: Nullable(Type.Number({ minimum: 0, maximum: 200 })),
    /** For ANNIVERSARY_TODAY only — years since customerSince.
     *  Engagement rules can branch on this ("first year: $10 off,
     *  fifth year: free product"). */
    yearsAsCustomer: Type.Optional(Type.Number({ minimum: 0, maximum: 200 })),
})
export type BirthdayEventData = Static<typeof BirthdayEventData>

/**
 * One-shot manual trigger — operator-initiated "fire birthday rewards
 * now" for a single contact, useful for backfilling missed days or
 * smoke-testing engagement rules without waiting for the daily worker.
 */
export const FireBirthdayManualRequest = Type.Object({
    contactId: ApId,
    /** Which event to fire. Defaults to BIRTHDAY_TODAY. */
    kind: Type.Optional(Type.Union([
        Type.Literal('birthday'),
        Type.Literal('anniversary'),
    ])),
})
export type FireBirthdayManualRequest = Static<typeof FireBirthdayManualRequest>
