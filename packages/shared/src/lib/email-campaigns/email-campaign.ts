import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { CustomerLifecycleStage } from '../crm/customer'

/**
 * Email campaigns + per-recipient sends.
 *
 * v1 ships transactional + bulk send via Resend, with open/click tracking
 * via Resend's webhook. Each campaign captures the recipients picked at
 * send time + the send-status of each, so operators get a metric line per
 * campaign (X sent / Y opened / Z clicked / N bounced) without a separate
 * analytics service.
 *
 * Trigger model: bulk campaigns send immediately on operator click. Future
 * scheduling lands as a follow-up — adds `scheduledAt` + a worker that
 * picks up SCHEDULED rows.
 *
 * Recipient selection: filter customers by lifecycleStage / tag. v1 keeps
 * the filter simple (single-criteria); multi-criteria segments and
 * funnel-stage filtering land as follow-ups once those merge.
 */

export enum EmailCampaignStatus {
    DRAFT = 'draft',
    SENDING = 'sending',
    SENT = 'sent',
    FAILED = 'failed',
}

export enum EmailSendStatus {
    QUEUED = 'queued',
    SENT = 'sent',
    DELIVERED = 'delivered',
    OPENED = 'opened',
    CLICKED = 'clicked',
    BOUNCED = 'bounced',
    COMPLAINED = 'complained',
    FAILED = 'failed',
}

export const EmailRecipientFilter = Type.Object({
    /** Filter by lifecycle stage (matches all customers in this stage). */
    lifecycleStage: Type.Optional(Type.Enum(CustomerLifecycleStage)),
    /** Filter by tag (any of). */
    tag: Type.Optional(Type.String()),
    /** Optional explicit list of customer IDs to send to (overrides above filters). */
    customerIds: Type.Optional(Type.Array(ApId)),
    /** Hard cap on send size — defaults to 1000 to prevent accidental blast. */
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 10000 })),
})
export type EmailRecipientFilter = Static<typeof EmailRecipientFilter>

export const EmailCampaign = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String(),
    /** Subject line — supports {firstName} / {displayName} placeholders. */
    subject: Type.String(),
    /** Body — text/html. Supports same placeholder set as subject. */
    body: Type.String(),
    /** From email — defaults to RESEND_DEFAULT_FROM_EMAIL when null. */
    fromEmail: Nullable(Type.String()),
    /** From display name. */
    fromName: Nullable(Type.String()),
    /** Reply-to email. */
    replyTo: Nullable(Type.String()),
    status: Type.Enum(EmailCampaignStatus),
    /** Snapshot of the recipient filter used. Audit + analytics. */
    recipientFilter: EmailRecipientFilter,
    /** Aggregate counters updated as Resend events come in. */
    sendCount: Type.Number(),
    deliveredCount: Type.Number(),
    openCount: Type.Number(),
    clickCount: Type.Number(),
    bounceCount: Type.Number(),
    failedCount: Type.Number(),
    sentAt: Nullable(Type.String()),
    errorMessage: Nullable(Type.String()),
    createdByUserId: Nullable(ApId),
})
export type EmailCampaign = Static<typeof EmailCampaign>

export const EmailSend = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Null when transactional / not part of a bulk campaign. */
    campaignId: Nullable(ApId),
    customerId: Nullable(ApId),
    toEmail: Type.String(),
    fromEmail: Type.String(),
    subject: Type.String(),
    /** Resend's message id — used for matching incoming webhooks. */
    providerMessageId: Nullable(Type.String()),
    status: Type.Enum(EmailSendStatus),
    sentAt: Nullable(Type.String()),
    deliveredAt: Nullable(Type.String()),
    openedAt: Nullable(Type.String()),
    clickedAt: Nullable(Type.String()),
    bouncedAt: Nullable(Type.String()),
    errorMessage: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type EmailSend = Static<typeof EmailSend>

export const CreateEmailCampaignRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    subject: Type.String({ minLength: 1, maxLength: 200 }),
    body: Type.String({ minLength: 1 }),
    fromEmail: Type.Optional(Type.String()),
    fromName: Type.Optional(Type.String()),
    replyTo: Type.Optional(Type.String()),
    recipientFilter: EmailRecipientFilter,
})
export type CreateEmailCampaignRequest = Static<typeof CreateEmailCampaignRequest>

export const UpdateEmailCampaignRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    subject: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    body: Type.Optional(Type.String({ minLength: 1 })),
    fromEmail: Type.Optional(Nullable(Type.String())),
    fromName: Type.Optional(Nullable(Type.String())),
    replyTo: Type.Optional(Nullable(Type.String())),
    recipientFilter: Type.Optional(EmailRecipientFilter),
})
export type UpdateEmailCampaignRequest = Static<typeof UpdateEmailCampaignRequest>

export const SendTransactionalEmailRequest = Type.Object({
    /** Required — recipient address. */
    to: Type.String({ minLength: 3, maxLength: 320 }),
    /** Optional — links the send row to a customer for the timeline + analytics. */
    customerId: Type.Optional(ApId),
    subject: Type.String({ minLength: 1, maxLength: 200 }),
    body: Type.String({ minLength: 1 }),
    fromEmail: Type.Optional(Type.String()),
    fromName: Type.Optional(Type.String()),
    replyTo: Type.Optional(Type.String()),
    /** Free-form for downstream use (e.g. {flowRunId, source}). Stored on the send row. */
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type SendTransactionalEmailRequest = Static<typeof SendTransactionalEmailRequest>

export const PreviewRecipientCountRequest = Type.Object({
    recipientFilter: EmailRecipientFilter,
})
export type PreviewRecipientCountRequest = Static<typeof PreviewRecipientCountRequest>

export const PreviewRecipientCountResponse = Type.Object({
    count: Type.Number(),
    cappedAt: Nullable(Type.Number()),
})
export type PreviewRecipientCountResponse = Static<typeof PreviewRecipientCountResponse>
