import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Project-level Communications defaults. Every block / feature that
 * sends an SMS or email reads from here when its delivery mode is
 * `default`. Operators set these once per project and every promo,
 * review-request, and engagement send inherits.
 *
 * One row per project (1:1). Created lazily — first read returns
 * derived defaults (first phone number, project name as brand)
 * until the operator explicitly saves.
 */

export enum EmailDomainStatus {
    /** v1 default — sends through platform Resend with operator's
     *  reply-to. Spam-friendly because the From line uses the
     *  platform's verified domain. */
    PLATFORM = 'platform',
    /** v2 — operator added DKIM/SPF records and Resend verified the
     *  domain. From line uses the operator's domain. */
    VERIFIED = 'verified',
}

export const CommunicationsDefaults = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    /** FK to project_phone_number. Null if the project has none yet —
     *  default-mode SMS is then unusable until the operator buys a
     *  number. */
    defaultSmsPhoneNumberId: Nullable(ApId),
    /** Display name on outbound emails (From: "Joe's Tacos <…>"). */
    defaultEmailFromName: Nullable(Type.String({ maxLength: 100 })),
    /** Reply-To address — where customer replies land in the
     *  operator's inbox. Validated as an email. */
    defaultEmailReplyTo: Nullable(Type.String({ maxLength: 200, format: 'email' })),
    /** v1 always 'platform'; v2 unlocks 'verified' after DKIM check. */
    defaultEmailDomainStatus: Type.Enum(EmailDomainStatus),
    /** Brand label that feeds {brandName} substitution in templates.
     *  Falls back to project.displayName when null. */
    brandName: Nullable(Type.String({ maxLength: 100 })),
    /** Where customers reach the operator with questions —
     *  {supportEmail}, {supportPhone} substitutions. Used in
     *  "reply STOP" + "questions? reach us at…" copy. */
    supportEmail: Nullable(Type.String({ maxLength: 200, format: 'email' })),
    supportPhone: Nullable(Type.String({ maxLength: 30 })),
})
export type CommunicationsDefaults = Static<typeof CommunicationsDefaults>

export const UpdateCommunicationsDefaultsRequest = Type.Object({
    defaultSmsPhoneNumberId: Type.Optional(Nullable(ApId)),
    defaultEmailFromName: Type.Optional(Nullable(Type.String({ maxLength: 100 }))),
    defaultEmailReplyTo: Type.Optional(Nullable(Type.String({ maxLength: 200, format: 'email' }))),
    brandName: Type.Optional(Nullable(Type.String({ maxLength: 100 }))),
    supportEmail: Type.Optional(Nullable(Type.String({ maxLength: 200, format: 'email' }))),
    supportPhone: Type.Optional(Nullable(Type.String({ maxLength: 30 }))),
})
export type UpdateCommunicationsDefaultsRequest = Static<typeof UpdateCommunicationsDefaultsRequest>

/**
 * Resolved-for-render shape — what the server actually uses when a
 * block is in `default` mode. Computed by merging the row above with
 * sensible fallbacks so a freshly-created project still works.
 */
export interface ResolvedCommunicationsDefaults {
    smsPhoneNumberId: string | null
    smsPhoneNumber: string | null
    emailFromName: string
    emailReplyTo: string | null
    emailDomainStatus: EmailDomainStatus
    brandName: string
    supportEmail: string | null
    supportPhone: string | null
}
