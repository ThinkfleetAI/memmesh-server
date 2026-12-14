import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum InteractionType {
    INBOUND_CALL = 'inbound_call',
    OUTBOUND_CALL = 'outbound_call',
    INBOUND_SMS = 'inbound_sms',
    OUTBOUND_SMS = 'outbound_sms',
    INBOUND_EMAIL = 'inbound_email',
    OUTBOUND_EMAIL = 'outbound_email',
    CHAT = 'chat',
    REVIEW_POSTED = 'review_posted',
    REVIEW_REPLIED = 'review_replied',
    APPOINTMENT_SCHEDULED = 'appointment_scheduled',
    APPOINTMENT_COMPLETED = 'appointment_completed',
    APPOINTMENT_NOSHOW = 'appointment_noshow',
    APPOINTMENT_CANCELED = 'appointment_canceled',
    FORM_SUBMITTED = 'form_submitted',
    NOTE = 'note',
    SYSTEM = 'system',
}

export enum InteractionDirection {
    INBOUND = 'inbound',
    OUTBOUND = 'outbound',
    SYSTEM = 'system',
}

export enum InteractionSentiment {
    POSITIVE = 'positive',
    NEUTRAL = 'neutral',
    NEGATIVE = 'negative',
    UNKNOWN = 'unknown',
}

export enum RelatedEntityType {
    VOICE_CALL = 'voice_call',
    CHATBOT_CONVERSATION = 'chatbot_conversation',
    REVIEW = 'review',
    APPOINTMENT = 'appointment',
    FLOW_RUN = 'flow_run',
}

export const Interaction = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    locationId: Nullable(ApId),
    customerId: ApId,
    contactPointId: Nullable(ApId),
    type: Type.Enum(InteractionType),
    direction: Type.Enum(InteractionDirection),
    occurredAt: Type.String(),
    durationSeconds: Nullable(Type.Integer()),
    summary: Nullable(Type.String()),
    sentiment: Type.Enum(InteractionSentiment),
    chatbotId: Nullable(ApId),
    agentName: Nullable(Type.String()),
    relatedEntityType: Nullable(Type.Enum(RelatedEntityType)),
    relatedEntityId: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type Interaction = Static<typeof Interaction>

export const CreateInteractionRequest = Type.Object({
    customerId: ApId,
    contactPointId: Type.Optional(ApId),
    type: Type.Enum(InteractionType),
    direction: Type.Enum(InteractionDirection),
    occurredAt: Type.Optional(Type.String()),
    durationSeconds: Type.Optional(Type.Integer()),
    summary: Type.Optional(Type.String()),
    sentiment: Type.Optional(Type.Enum(InteractionSentiment)),
    chatbotId: Type.Optional(ApId),
    agentName: Type.Optional(Type.String()),
    relatedEntityType: Type.Optional(Type.Enum(RelatedEntityType)),
    relatedEntityId: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    locationId: Type.Optional(ApId),
})
export type CreateInteractionRequest = Static<typeof CreateInteractionRequest>

export const InteractionListQuery = Type.Object({
    customerId: Type.Optional(ApId),
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
    cursor: Type.Optional(Type.String()),
    type: Type.Optional(Type.Enum(InteractionType)),
    since: Type.Optional(Type.String()),
})
export type InteractionListQuery = Static<typeof InteractionListQuery>
