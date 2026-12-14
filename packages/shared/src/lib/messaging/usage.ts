import { Static, Type } from '@sinclair/typebox'

/**
 * Messaging usage rollup — per-platform monthly counters that surface
 * "how much of your plan's quota have you used this month".
 *
 * Mirrors the Stripe meter events the platform fires on every send, but
 * stored locally so the usage dashboard doesn't have to query Stripe's
 * usage-records API on every page load.
 *
 * Period format is `YYYY-MM` (UTC). Counters are incremented atomically
 * by `messagingUsageService.incrementUsage` inside the same call site as
 * `stripeMeteringService.recordMeterEvent`, so the two stay in lockstep.
 */

/** Meters tracked for usage display. Subset of Stripe MeterName — these
 *  are the ones plans expose a quota for. */
export enum MessagingUsageMeter {
    EMAIL_SEND = 'email_send',
    SMS_SEND = 'sms_send',
    RCS_SEND = 'rcs_send',
    WHATSAPP_SEND = 'whatsapp_send',
    PUSH_SEND = 'push_send',
    VOICE_MINUTES = 'voice_minutes',
}

export const MessagingUsageMeterTotal = Type.Object({
    meter: Type.Enum(MessagingUsageMeter),
    /** Total units consumed in the current period — emails sent, SMS
     *  segments, voice minutes (decimal), etc. */
    used: Type.Number(),
    /** Quota included in the platform's current plan. 0 = not enabled
     *  on this plan; null = unlimited. */
    included: Type.Union([Type.Number(), Type.Null()]),
    /** Convenience field — `used` / `included` clamped to [0, 1]. Null
     *  when `included` is null (unlimited) or 0. */
    fractionUsed: Type.Union([Type.Number(), Type.Null()]),
})
export type MessagingUsageMeterTotal = Static<typeof MessagingUsageMeterTotal>

export const MessagingUsageSummary = Type.Object({
    /** Period in `YYYY-MM` UTC. The dashboard always reports the current
     *  UTC month — historical lookback comes later. */
    period: Type.String(),
    platformId: Type.String(),
    /** Per-meter totals — emitted in MessagingUsageMeter enum order so
     *  the UI can render them consistently without re-sorting. */
    meters: Type.Array(MessagingUsageMeterTotal),
    /** ISO timestamp the summary was assembled at — useful for "as of"
     *  display. */
    assembledAt: Type.String(),
})
export type MessagingUsageSummary = Static<typeof MessagingUsageSummary>

/** Single project's usage row — one per (project, meter). */
export const MessagingUsageProjectRow = Type.Object({
    projectId: Type.String(),
    /** Display name from the project row at query time. Null when the
     *  project record is gone (historical usage row outlived deletion). */
    projectDisplayName: Type.Union([Type.String(), Type.Null()]),
    meter: Type.Enum(MessagingUsageMeter),
    used: Type.Number(),
})
export type MessagingUsageProjectRow = Static<typeof MessagingUsageProjectRow>

/** Per-project breakdown response — flat list of (project, meter, used)
 *  rows. UI groups by project for display. */
export const MessagingUsageProjectBreakdown = Type.Object({
    period: Type.String(),
    platformId: Type.String(),
    rows: Type.Array(MessagingUsageProjectRow),
    assembledAt: Type.String(),
})
export type MessagingUsageProjectBreakdown = Static<typeof MessagingUsageProjectBreakdown>
