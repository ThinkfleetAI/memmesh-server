import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { CommunicationChannel } from '../crm/customer-opt-out'

/**
 * Campaign — channel-agnostic bulk send. Picks a Message Template and a
 * recipient audience, runs through an Activepieces flow under the hood
 * (auto-generated for Simple mode, operator-authored for Advanced),
 * meters every send through the chargeable-actions billing path, and
 * writes a CampaignRecipient row per send for delivery tracking.
 *
 * Schema is forward-compatible with v2/v3 (recurring, drip, triggered,
 * lead-list audience) — those JSONB shapes are all defined here even
 * though v1 service code only handles oneshot + customer-segment +
 * customer-list + single-recipient.
 */

// ─── Status ─────────────────────────────────────────────────────────

export enum CampaignStatus {
    DRAFT = 'draft',
    /** Future-dated send queued, recurring waiting for next cron tick, or
     *  drip/triggered campaign waiting on enrollment events. */
    SCHEDULED = 'scheduled',
    /** Currently executing (audience resolved, recipients being sent). */
    SENDING = 'sending',
    /** Terminal state for one-shot campaigns. Recurring/drip campaigns
     *  loop back to SCHEDULED after each tick rather than landing here. */
    SENT = 'sent',
    /** Operator-paused; can be resumed. */
    PAUSED = 'paused',
    CANCELLED = 'cancelled',
    FAILED = 'failed',
}

// ─── Audience (polymorphic) ─────────────────────────────────────────

export enum CampaignAudienceType {
    /** Filter on the Customer table (lifecycleStage / tags / source). */
    CUSTOMER_SEGMENT = 'customer_segment',
    /** Saved Static List of Customer IDs (incl. CSV-imported lists). */
    CUSTOMER_LIST = 'customer_list',
    /** v3 — Lead Profiles (prospects, not customers yet). */
    LEAD_LIST = 'lead_list',
    /** Test send to one specific contact. */
    SINGLE = 'single',
}

const AudienceCustomerSegment = Type.Object({
    type: Type.Literal(CampaignAudienceType.CUSTOMER_SEGMENT),
    /** Filter shape mirrors EmailRecipientFilter today — keep alignment so
     *  the existing Customer query layer can resolve both. */
    lifecycleStages: Type.Optional(Type.Array(Type.String())),
    tags: Type.Optional(Type.Array(Type.String())),
    sources: Type.Optional(Type.Array(Type.String())),
    /** Hard ceiling on the resolved audience size — operator safety net. */
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100000 })),
})

const AudienceCustomerList = Type.Object({
    type: Type.Literal(CampaignAudienceType.CUSTOMER_LIST),
    staticListId: ApId,
})

const AudienceLeadList = Type.Object({
    type: Type.Literal(CampaignAudienceType.LEAD_LIST),
    leadProfileIds: Type.Array(ApId),
})

const AudienceSingle = Type.Object({
    type: Type.Literal(CampaignAudienceType.SINGLE),
    customerId: Type.Optional(Nullable(ApId)),
    leadProfileId: Type.Optional(Nullable(ApId)),
    /** Multi-contact extension. When present, takes precedence over `customerId`. */
    customerIds: Type.Optional(Type.Array(ApId)),
    leadProfileIds: Type.Optional(Type.Array(ApId)),
})

export const CampaignAudience = Type.Union([
    AudienceCustomerSegment,
    AudienceCustomerList,
    AudienceLeadList,
    AudienceSingle,
])
export type CampaignAudience = Static<typeof CampaignAudience>

// ─── Schedule (polymorphic) ─────────────────────────────────────────

export enum CampaignScheduleType {
    /** Send as soon as the operator hits "Send now". */
    ONESHOT_NOW = 'oneshot_now',
    /** Send at a specific future timestamp. */
    ONESHOT_AT = 'oneshot_at',
    /** v2 — recurring on a cron expression. */
    RECURRING = 'recurring',
    /** v2 — drip sequence; each step is offset from enrollment time. */
    DRIP = 'drip',
    /** v3 — fires when a contact enters a segment / triggers a flow. */
    TRIGGERED = 'triggered',
}

const ScheduleOneshotNow = Type.Object({
    type: Type.Literal(CampaignScheduleType.ONESHOT_NOW),
})

const ScheduleOneshotAt = Type.Object({
    type: Type.Literal(CampaignScheduleType.ONESHOT_AT),
    /** ISO-8601 UTC. */
    sendAt: Type.String(),
})

const ScheduleRecurring = Type.Object({
    type: Type.Literal(CampaignScheduleType.RECURRING),
    cron: Type.String(),
    /** IANA tz the cron should evaluate against. Falls back to project tz. */
    timezone: Type.Optional(Nullable(Type.String())),
    /** Optional end date — stops firing after this. */
    until: Type.Optional(Nullable(Type.String())),
})

const DripStep = Type.Object({
    /** Offset from enrollment in minutes (Day 0 = 0, Day 3 = 4320, etc.). */
    offsetMinutes: Type.Number({ minimum: 0 }),
    templateId: ApId,
    /** Channel can vary per step (e.g. SMS day-0, Email day-3). */
    channel: Type.Enum(CommunicationChannel),
})

const ScheduleDrip = Type.Object({
    type: Type.Literal(CampaignScheduleType.DRIP),
    steps: Type.Array(DripStep, { minItems: 1, maxItems: 12 }),
})

const TriggerSourceSegmentEntry = Type.Object({
    type: Type.Literal('segment_entry'),
    /** Matches a CampaignAudienceType.CUSTOMER_SEGMENT shape — when a
     *  customer transitions INTO this segment, they get enrolled. */
    segment: AudienceCustomerSegment,
})

const TriggerSourceFlowEvent = Type.Object({
    type: Type.Literal('flow_event'),
    flowId: ApId,
    eventType: Type.String(),
})

const ScheduleTriggered = Type.Object({
    type: Type.Literal(CampaignScheduleType.TRIGGERED),
    source: Type.Union([TriggerSourceSegmentEntry, TriggerSourceFlowEvent]),
})

export const CampaignSchedule = Type.Union([
    ScheduleOneshotNow,
    ScheduleOneshotAt,
    ScheduleRecurring,
    ScheduleDrip,
    ScheduleTriggered,
])
export type CampaignSchedule = Static<typeof CampaignSchedule>

// ─── Compliance ─────────────────────────────────────────────────────

const QuietHoursTimezoneSource = Type.Union([
    /** Use each recipient's individual timezone if known; else fall back
     *  to the project timezone. Default and recommended. */
    Type.Literal('recipient'),
    /** Always use the project timezone, even when recipient tz is known. */
    Type.Literal('project'),
])

const QuietHoursConfig = Type.Object({
    enabled: Type.Boolean(),
    /** 0–23. Sends in [startHour, endHour) local time are deferred. */
    startHour: Type.Number({ minimum: 0, maximum: 23 }),
    endHour: Type.Number({ minimum: 0, maximum: 23 }),
    timezoneSource: QuietHoursTimezoneSource,
})

const FrequencyCapConfig = Type.Object({
    enabled: Type.Boolean(),
    maxPerWindow: Type.Number({ minimum: 1, maximum: 1000 }),
    windowHours: Type.Number({ minimum: 1, maximum: 168 }),
})

export const CampaignCompliance = Type.Object({
    /** Always true in v1 — UI doesn't expose this. Stored on the row so
     *  audit trails can prove enforcement at send time. */
    honorOptOut: Type.Boolean(),
    quietHours: QuietHoursConfig,
    frequencyCap: FrequencyCapConfig,
})
export type CampaignCompliance = Static<typeof CampaignCompliance>

// ─── Outbound voice script ──────────────────────────────────────────

/**
 * Per-campaign overrides for VOICE campaigns. Operators run the same
 * agent for inbound + outbound calls but want a different opening
 * line and (optionally) extra system-prompt context for the
 * outbound use case (e.g. "you're calling about appointment
 * reminders, identify yourself in the first sentence, hang up
 * if asked").
 *
 * Both fields optional — operators only override what's worth
 * overriding for this specific campaign.
 *
 * Inbound calls and ad-hoc voice testing ignore this field — only
 * voice-channel campaign dispatch reads it.
 */
export const VoiceScript = Type.Object({
    /** Spoken first when the callee picks up. Replaces
     *  `chatbot.greeting` for this campaign's calls. Plain text only
     *  — TTS reads it verbatim. */
    greeting: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    /** Appended to the agent's system prompt as a final
     *  "## Outbound campaign context" section. Use for campaign-
     *  specific framing the agent should apply on every call:
     *  "You're calling to confirm tomorrow's lunch reservation.
     *  Don't try to upsell." */
    systemPromptAddendum: Type.Optional(Nullable(Type.String({ maxLength: 2000 }))),
})
export type VoiceScript = Static<typeof VoiceScript>

// ─── Sending ────────────────────────────────────────────────────────

export enum CampaignSendingType {
    /** Service auto-generates a one-shot Activepieces flow at send time:
     *  trigger → loop over recipients → channel-specific send-piece →
     *  log to CampaignRecipient. The operator never sees or edits the
     *  flow unless they want to clone it. */
    AUTO_FLOW = 'auto_flow',
    /** Operator points at an existing flow that already implements the
     *  send logic (branching, delays, retries). Campaign just provides
     *  the audience snapshot + schedule trigger. */
    CUSTOM_FLOW = 'custom_flow',
}

const SendingAutoFlow = Type.Object({
    type: Type.Literal(CampaignSendingType.AUTO_FLOW),
    /** Set to the generated flow id once the campaign starts running, so
     *  the operator can navigate to the flow run history. Null until the
     *  first send. */
    generatedFlowId: Type.Optional(Nullable(ApId)),
})

const SendingCustomFlow = Type.Object({
    type: Type.Literal(CampaignSendingType.CUSTOM_FLOW),
    flowId: ApId,
})

export const CampaignSending = Type.Union([SendingAutoFlow, SendingCustomFlow])
export type CampaignSending = Static<typeof CampaignSending>

// ─── Metrics ────────────────────────────────────────────────────────

export const CampaignMetrics = Type.Object({
    /** Total recipients in the resolved audience snapshot. */
    queued: Type.Number(),
    /** Recipients filtered out at audience-resolution because they had a
     *  matching opt-out. Critical for compliance audits. */
    skippedOptOut: Type.Number(),
    /** Recipients deferred from their original send time to the next
     *  allowed quiet-hours window. They still send eventually. */
    deferredQuietHours: Type.Number(),
    /** Recipients deferred to their per-contact send-time preference
     *  (Lattice SEND_TIME_PREFERENCE pattern). Set only when
     *  `useSmartSendTime` is on. They still send — just at the time the
     *  contact historically engages most. */
    deferredSmartSendTime: Type.Optional(Type.Number()),
    /** Recipients dropped because the campaign channel doesn't match the
     *  contact's CHANNEL_PREFERENCE pattern. Set only when
     *  `respectChannelPreference` is on. */
    skippedChannelPreference: Type.Optional(Type.Number()),
    /** Recipients dropped because they hit a frequency-cap limit. */
    skippedFrequencyCap: Type.Number(),
    /** Provider accepted the message. */
    sent: Type.Number(),
    /** Provider confirmed delivery (Twilio status callback, Resend webhook). */
    delivered: Type.Number(),
    /** Email-only — Resend open pixel hit. */
    opened: Type.Number(),
    /** Email-only — Resend click event. */
    clicked: Type.Number(),
    /** SMS-only — recipient replied (any reply, not just STOP). */
    replied: Type.Number(),
    /** Hard or soft bounce. */
    bounced: Type.Number(),
    /** Provider rejected or send threw an error. */
    failed: Type.Number(),
    /** Recipients who opted out as a result of this campaign (STOP reply,
     *  unsubscribe-link click, etc.). */
    unsubscribed: Type.Number(),
})
export type CampaignMetrics = Static<typeof CampaignMetrics>

export const EMPTY_CAMPAIGN_METRICS: CampaignMetrics = {
    queued: 0,
    skippedOptOut: 0,
    deferredQuietHours: 0,
    deferredSmartSendTime: 0,
    skippedChannelPreference: 0,
    skippedFrequencyCap: 0,
    sent: 0,
    delivered: 0,
    opened: 0,
    clicked: 0,
    replied: 0,
    bounced: 0,
    failed: 0,
    unsubscribed: 0,
}

// ─── Public Archive ────────────────────────────────────────────────

/**
 * Public archive — operators can promote a SENT campaign to a permalink
 * page (`/v1/c/:projectId/:slug`) so the rendered email body lives on as
 * an evergreen asset (shareable on social, indexable, embed-able). Only
 * email-channel campaigns archive in v1; SMS/voice bodies don't render
 * meaningfully out of context.
 *
 * Rendering at request time uses an *empty* placeholder context — no
 * recipient identity is leaked. Templates that lean heavily on
 * `{contact.firstName}` etc. will render those as empty strings; the
 * editor surfaces this so operators can decide whether to enable.
 */
export const CampaignArchive = Type.Object({
    enabled: Type.Boolean(),
    /** URL-safe slug, unique within the project. Auto-generated from the
     *  campaign name on first enable; overridable. */
    publicSlug: Nullable(Type.String({ minLength: 1, maxLength: 96 })),
    /** Optional page title override (falls back to campaign.name). */
    title: Type.Optional(Nullable(Type.String({ maxLength: 200 }))),
    /** Optional meta/OG description for the archive page. */
    description: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    /** When false, the page emits `<meta name="robots" content="noindex">`.
     *  Defaults to false on enable so operators opt-in to indexing. */
    allowIndexing: Type.Optional(Type.Boolean()),
})
export type CampaignArchive = Static<typeof CampaignArchive>

// ─── Top-level Campaign ────────────────────────────────────────────

export const Campaign = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String(),
    status: Type.Enum(CampaignStatus),
    channel: Type.Enum(CommunicationChannel),
    /** FK to ClawdbotMessageTemplate. Null when sending uses a custom
     *  flow that produces its own content (rare; advanced mode). For
     *  VOICE campaigns this is always null — the agent's system prompt
     *  is the "content". */
    templateId: Nullable(ApId),
    /** FK to Chatbot — required for VOICE campaigns (the agent that
     *  takes each outbound call). Null for all other channels. */
    chatbotId: Nullable(ApId),
    /** Voice-channel-only — operator-authored greeting + prompt
     *  addendum that override the agent's defaults for calls placed
     *  by this specific campaign. Null on every non-voice channel
     *  and on voice campaigns that haven't customized the script. */
    voiceScript: Type.Optional(Nullable(VoiceScript)),
    audience: CampaignAudience,
    schedule: CampaignSchedule,
    compliance: CampaignCompliance,
    sending: CampaignSending,
    /** When true, per-recipient send time is shifted to the contact's
     *  Lattice SEND_TIME_PREFERENCE pattern (the hour they historically
     *  open/engage). Recipients without a confident pattern fall through
     *  to the campaign's normal schedule. Default false — opt in per
     *  campaign so existing workflows don't change behavior. */
    useSmartSendTime: Type.Optional(Type.Boolean()),
    /** When true, recipients whose Lattice CHANNEL_PREFERENCE pattern
     *  disagrees with this campaign's channel are suppressed (counted
     *  under `metrics.skippedChannelPreference`). Recipients with no
     *  pattern, or with the matching preferred channel, pass through.
     *  Default false. */
    respectChannelPreference: Type.Optional(Type.Boolean()),
    metrics: CampaignMetrics,
    /** Public-archive settings. Null/undefined on legacy rows. */
    archive: Type.Optional(Nullable(CampaignArchive)),
    /** Denormalized from `schedule` for indexed querying ("what scheduled
     *  campaigns are due in the next minute"). Null for ONESHOT_NOW once
     *  it has fired, RECURRING (next-tick computed elsewhere), and TRIGGERED. */
    scheduledAt: Nullable(Type.String()),
    startedAt: Nullable(Type.String()),
    completedAt: Nullable(Type.String()),
    lastError: Nullable(Type.String()),
    createdByUserId: Nullable(ApId),
})
export type Campaign = Static<typeof Campaign>

// ─── Per-recipient row ─────────────────────────────────────────────

export enum CampaignRecipientStatus {
    /** Audience resolved, send not yet attempted. */
    PENDING = 'pending',
    /** Provider accepted; awaiting delivery confirmation. */
    SENT = 'sent',
    DELIVERED = 'delivered',
    OPENED = 'opened',
    CLICKED = 'clicked',
    REPLIED = 'replied',
    BOUNCED = 'bounced',
    FAILED = 'failed',
    /** Filtered out at audience-resolution time because the contact had
     *  a matching opt-out. Recorded for audit but never sent. */
    SKIPPED_OPT_OUT = 'skipped_opt_out',
    /** Filtered out because they hit the frequency cap. */
    SKIPPED_FREQUENCY_CAP = 'skipped_frequency_cap',
    /** Quiet hours hit at send time; rescheduled for the next allowed
     *  window. `scheduledFor` reflects the new send time. */
    DEFERRED = 'deferred',
}

export const CampaignRecipient = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    campaignId: ApId,
    /** One of these two MUST be set unless the recipient came from a
     *  manual single-send identifier-only target. */
    customerId: Nullable(ApId),
    leadProfileId: Nullable(ApId),
    channel: Type.Enum(CommunicationChannel),
    /** Normalized email or E.164 phone — same value the OptOut table uses. */
    identifier: Type.String(),
    status: Type.Enum(CampaignRecipientStatus),
    /** Provider's message id — Resend's id, Twilio's SID, etc. Used to
     *  match incoming webhook events back to this row. */
    providerMessageId: Nullable(Type.String()),
    /** Recipient-specific send time. For ONESHOT_NOW/AT this is the
     *  campaign's scheduled time. For DRIP this is enrollment + step
     *  offset. For DEFERRED this is the rescheduled-from-quiet-hours
     *  time. Null = sent on campaign tick directly. */
    scheduledFor: Nullable(Type.String()),
    sentAt: Nullable(Type.String()),
    deliveredAt: Nullable(Type.String()),
    openedAt: Nullable(Type.String()),
    clickedAt: Nullable(Type.String()),
    repliedAt: Nullable(Type.String()),
    failedAt: Nullable(Type.String()),
    errorMessage: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type CampaignRecipient = Static<typeof CampaignRecipient>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreateCampaignRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 255 }),
    channel: Type.Enum(CommunicationChannel),
    templateId: Type.Optional(Nullable(ApId)),
    /** Required when channel === VOICE; ignored otherwise. */
    chatbotId: Type.Optional(Nullable(ApId)),
    /** Voice-channel-only — outbound greeting + system-prompt
     *  addendum overrides for this campaign's calls. */
    voiceScript: Type.Optional(Nullable(VoiceScript)),
    audience: CampaignAudience,
    schedule: CampaignSchedule,
    /** Both compliance and sending fall back to safe defaults when omitted
     *  (honorOptOut: true, quiet-hours enabled 21–08 recipient tz, auto-flow). */
    compliance: Type.Optional(CampaignCompliance),
    sending: Type.Optional(CampaignSending),
    useSmartSendTime: Type.Optional(Type.Boolean()),
    respectChannelPreference: Type.Optional(Type.Boolean()),
    archive: Type.Optional(Nullable(CampaignArchive)),
})
export type CreateCampaignRequest = Static<typeof CreateCampaignRequest>

export const UpdateCampaignRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    status: Type.Optional(Type.Enum(CampaignStatus)),
    channel: Type.Optional(Type.Enum(CommunicationChannel)),
    templateId: Type.Optional(Nullable(ApId)),
    voiceScript: Type.Optional(Nullable(VoiceScript)),
    audience: Type.Optional(CampaignAudience),
    schedule: Type.Optional(CampaignSchedule),
    compliance: Type.Optional(CampaignCompliance),
    sending: Type.Optional(CampaignSending),
    useSmartSendTime: Type.Optional(Type.Boolean()),
    respectChannelPreference: Type.Optional(Type.Boolean()),
    archive: Type.Optional(Nullable(CampaignArchive)),
})
export type UpdateCampaignRequest = Static<typeof UpdateCampaignRequest>
