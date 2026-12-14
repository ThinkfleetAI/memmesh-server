import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum AgentEventType {
    WEBHOOK = 'WEBHOOK',
    FLOW_COMPLETION = 'FLOW_COMPLETION',
    SCHEDULE = 'SCHEDULE',
    CUSTOM = 'CUSTOM',
}

export const AgentEventSubscription = Type.Object({
    ...BaseModelSchema,
    chatbotId: ApId,
    projectId: ApId,
    platformId: Type.String(),
    eventType: Type.Enum(AgentEventType),
    eventPattern: Type.Optional(Nullable(Type.String())),
    messageTemplate: Type.String(),
    enabled: Type.Boolean(),
    webhookToken: Type.Optional(Nullable(Type.String())),
    webhookPath: Type.Optional(Nullable(Type.String())),
    metadata: Type.Optional(Type.Unknown()),
})
export type AgentEventSubscription = Static<typeof AgentEventSubscription>

export const CreateAgentEventSubscriptionRequest = Type.Object({
    eventType: Type.Enum(AgentEventType),
    eventPattern: Type.Optional(Type.String()),
    messageTemplate: Type.String({ minLength: 1 }),
    enabled: Type.Optional(Type.Boolean()),
    metadata: Type.Optional(Type.Unknown()),
})
export type CreateAgentEventSubscriptionRequest = Static<typeof CreateAgentEventSubscriptionRequest>

export const UpdateAgentEventSubscriptionRequest = Type.Partial(Type.Object({
    eventPattern: Type.String(),
    messageTemplate: Type.String(),
    enabled: Type.Boolean(),
    metadata: Type.Unknown(),
}))
export type UpdateAgentEventSubscriptionRequest = Static<typeof UpdateAgentEventSubscriptionRequest>
