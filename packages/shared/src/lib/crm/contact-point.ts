import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum ContactPointType {
    PHONE = 'phone',
    EMAIL = 'email',
    SMS = 'sms',
    WHATSAPP = 'whatsapp',
    FACEBOOK_MESSENGER = 'facebook_messenger',
    INSTAGRAM = 'instagram',
    /** Device token for FCM (web/Android) push delivery. The `value` field
     *  holds the raw FCM registration token; an `isPrimary` token per
     *  customer is the default target. Tokens rotate, so the registration
     *  endpoint upserts on (customerId, value). */
    PUSH_TOKEN = 'push_token',
}

export enum ConsentStatus {
    UNKNOWN = 'unknown',
    GRANTED = 'granted',
    REVOKED = 'revoked',
}

export const ContactPoint = Type.Object({
    ...BaseModelSchema,
    customerId: ApId,
    platformId: ApId,
    projectId: ApId,
    type: Type.Enum(ContactPointType),
    value: Type.String(),
    isPrimary: Type.Boolean(),
    isVerified: Type.Boolean(),
    consentStatus: Type.Enum(ConsentStatus),
    consentGrantedAt: Nullable(Type.String()),
    consentRevokedAt: Nullable(Type.String()),
    optOutKeyword: Nullable(Type.String()),
})
export type ContactPoint = Static<typeof ContactPoint>

export const CreateContactPointRequest = Type.Object({
    customerId: ApId,
    type: Type.Enum(ContactPointType),
    value: Type.String({ minLength: 1 }),
    isPrimary: Type.Optional(Type.Boolean()),
    consentStatus: Type.Optional(Type.Enum(ConsentStatus)),
})
export type CreateContactPointRequest = Static<typeof CreateContactPointRequest>

export const UpdateContactPointRequest = Type.Object({
    value: Type.Optional(Type.String({ minLength: 1 })),
    isPrimary: Type.Optional(Type.Boolean()),
    isVerified: Type.Optional(Type.Boolean()),
    consentStatus: Type.Optional(Type.Enum(ConsentStatus)),
})
export type UpdateContactPointRequest = Static<typeof UpdateContactPointRequest>
