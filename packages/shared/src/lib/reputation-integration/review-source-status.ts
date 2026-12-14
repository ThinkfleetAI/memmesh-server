import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Per-(project, source) health record for the reviews pipeline.
 * Captures the difference between "this is broken — operator must
 * act" and "this just hasn't run yet."
 *
 * The handler reads this before each sync tick and skips silently
 * when the source is in a known-bad state (e.g. Google quota=0).
 * The reviews-page UI reads it to render a banner with operator
 * guidance + a link to the relevant remediation form.
 */
export enum ReviewSourceStatusValue {
    /** Default state — never synced. Sync handler will attempt on next tick. */
    PENDING = 'pending',
    /** Last sync succeeded. */
    HEALTHY = 'healthy',
    /**
     * Hard-blocked at the source-system layer. Google: quota_limit_value=0
     * (operator must request quota via Google's form). Most QPM-zero
     * states stay until human approval — back off retries to 24h
     * instead of hammering every 15 min.
     */
    QUOTA_BLOCKED = 'quota_blocked',
    /** OAuth token rejected (revoked, expired refresh, missing scope). */
    AUTH_FAILED = 'auth_failed',
    /** Connection deleted or no app_connection exists for this source. */
    DISCONNECTED = 'disconnected',
    /** Catch-all for transient platform-side errors that auto-clear. */
    ERROR = 'error',
}

export enum ReviewSource {
    GOOGLE = 'google',
    YELP = 'yelp',
    FACEBOOK = 'facebook',
    TRUSTPILOT = 'trustpilot',
    TRIPADVISOR = 'tripadvisor',
}

export const ReviewSourceStatus = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    source: Type.Enum(ReviewSource),
    status: Type.Enum(ReviewSourceStatusValue),
    /** Human-readable explanation of `status` — shown verbatim in the
     *  UI banner. For Google quota=0, this is the raw API error text. */
    statusReason: Nullable(Type.String()),
    /** ISO timestamp of the most recent SUCCESSFUL sync (any rows
     *  inserted or updated). Independent of `lastErrorAt`. */
    lastSyncedAt: Nullable(Type.String()),
    /** ISO timestamp of the most recent FAILED sync attempt. Used by
     *  the back-off logic — if status=QUOTA_BLOCKED and this is
     *  within the last 24h, skip the next sync tick. */
    lastErrorAt: Nullable(Type.String()),
    /** Source-specific metadata (e.g. Google: { gcpProjectNumber }). */
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type ReviewSourceStatus = Static<typeof ReviewSourceStatus>
