import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Single source of truth for "can we send this contact a message on this
 * channel?" — checked by Campaigns, by ad-hoc piece sends (so a flow that
 * sends an SMS still respects an inbound STOP), and by future surfaces.
 *
 * One row per (projectId, channel, identifier) — opting out twice is a
 * no-op. Identifier is the normalized email or E.164 phone, kept on the
 * row even when a Customer exists so STOP-from-unknown-number scenarios
 * still work cleanly without a Customer FK.
 */

export enum CommunicationChannel {
    EMAIL = 'email',
    SMS = 'sms',
    RCS = 'rcs',
    WHATSAPP = 'whatsapp',
    PUSH = 'push',
    /** Outbound voice call placed via voiceCallService.initiateOutbound.
     *  Identifier maps to OptOutIdentifierType.PHONE (E.164). */
    VOICE = 'voice',
}

export enum OptOutIdentifierType {
    EMAIL = 'email',
    PHONE = 'phone',
    /** Raw FCM device token. Opt-out is per-token (uninstalling the app /
     *  revoking notification permission rotates the token, so the previous
     *  one effectively dies even without a CustomerOptOut row). */
    PUSH_TOKEN = 'push_token',
}

export enum OptOutReason {
    /** Explicit unsubscribe from a web form, customer portal, or operator UI. */
    USER_REQUEST = 'user_request',
    /** Inbound SMS reply matched STOP / QUIT / UNSUBSCRIBE / END / CANCEL. */
    SMS_STOP = 'sms_stop',
    /** Email list-unsubscribe header or footer-link click. */
    EMAIL_UNSUBSCRIBE = 'email_unsubscribe',
    /** Permanent delivery failure (mailbox doesn't exist, number disconnected). */
    HARD_BOUNCE = 'hard_bounce',
    /** Recipient marked us as spam. */
    SPAM_REPORT = 'spam_report',
    /** Operator revoked consent on behalf of the customer. */
    CONSENT_REVOKED = 'consent_revoked',
    /** CSV import without affirmative consent — auto-set per channel at
     *  import time (esp. SMS where TCPA requires affirmative opt-in). */
    NO_CONSENT_AT_IMPORT = 'no_consent_at_import',
    /** Platform admin action. */
    ADMIN = 'admin',
}

export const CustomerOptOut = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Optional FK to Customer. May be null when the opt-out came from a
     *  channel-only identifier we haven't yet matched to a Customer (e.g.
     *  an inbound SMS STOP from a number that isn't in our table yet). */
    customerId: Nullable(ApId),
    /** Normalized: lowercase email, or E.164 phone (e.g. "+15555550100"). */
    identifier: Type.String(),
    identifierType: Type.Enum(OptOutIdentifierType),
    channel: Type.Enum(CommunicationChannel),
    reason: Type.Enum(OptOutReason),
    /** Free-text breadcrumb describing where the opt-out originated, e.g.
     *  "campaign:abc123", "webhook:twilio:msg_xyz", "import:list_qrs",
     *  "admin". Helpful for audit trails — not parsed. */
    source: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type CustomerOptOut = Static<typeof CustomerOptOut>

export const CreateCustomerOptOutRequest = Type.Object({
    customerId: Type.Optional(Nullable(ApId)),
    identifier: Type.String({ minLength: 1, maxLength: 255 }),
    identifierType: Type.Enum(OptOutIdentifierType),
    channel: Type.Enum(CommunicationChannel),
    reason: Type.Enum(OptOutReason),
    source: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type CreateCustomerOptOutRequest = Static<typeof CreateCustomerOptOutRequest>
