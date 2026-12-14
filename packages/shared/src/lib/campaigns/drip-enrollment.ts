import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * DripEnrollment — one row per (DRIP campaign, customer) pairing. Tracks
 * which step the customer is currently waiting on and when the next step
 * should fire. The drip worker tick polls for `status='active' AND
 * nextFireAt <= now()` and walks each row forward through the steps.
 *
 * Enrollments are durable: a worker crash mid-tick resumes cleanly because
 * lastFiredAt + currentStep on each row is the source of truth, not any
 * in-memory queue.
 *
 * Cancellation cascade: when a Campaign moves to CANCELLED status, all
 * its active enrollments get marked CANCELLED too. Same for opt-outs —
 * if a customer opts out mid-sequence, future ticks skip their enrollment
 * and mark it UNSUBSCRIBED.
 */

export enum DripEnrollmentStatus {
    /** Moving through steps — worker tick will fire when nextFireAt hits. */
    ACTIVE = 'active',
    /** Finished all steps. Terminal. */
    COMPLETED = 'completed',
    /** Customer opted out mid-sequence. Terminal. */
    UNSUBSCRIBED = 'unsubscribed',
    /** Operator cancelled the parent campaign or the enrollment directly. */
    CANCELLED = 'cancelled',
    /** Per-recipient send error that didn't recover. Terminal. */
    FAILED = 'failed',
}

export const DripEnrollment = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    campaignId: ApId,
    customerId: ApId,
    /** When the customer entered the drip — anchor point for offset
     *  calculations on every step. */
    enrolledAt: Type.String(),
    /** Zero-indexed pointer into Campaign.schedule.steps. */
    currentStep: Type.Number(),
    status: Type.Enum(DripEnrollmentStatus),
    /** Computed scheduledAt for the NEXT step's send. Null when terminal
     *  (completed / cancelled / unsubscribed / failed). */
    nextFireAt: Nullable(Type.String()),
    lastFiredAt: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type DripEnrollment = Static<typeof DripEnrollment>
