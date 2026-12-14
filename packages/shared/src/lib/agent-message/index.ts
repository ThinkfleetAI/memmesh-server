import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum AgentMessageStatus {
    PENDING = 'PENDING',
    DELIVERED = 'DELIVERED',
    READ = 'READ',
    FAILED = 'FAILED',
}

export const AgentMessage = Type.Object({
    ...BaseModelSchema,
    fromChatbotId: ApId,
    toChatbotId: ApId,
    projectId: ApId,
    platformId: Type.String(),
    content: Type.String(),
    status: Type.Enum(AgentMessageStatus),
    responseContent: Nullable(Type.String()),
    replyToMessageId: Nullable(Type.String()),
    metadata: Type.Optional(Type.Unknown()),
})
export type AgentMessage = Static<typeof AgentMessage>

export const SendAgentMessageRequest = Type.Object({
    toChatbotId: Type.String({ minLength: 1 }),
    content: Type.String({ minLength: 1 }),
    awaitResponse: Type.Optional(Type.Boolean()),
    metadata: Type.Optional(Type.Unknown()),
})
export type SendAgentMessageRequest = Static<typeof SendAgentMessageRequest>

export const ReplyAgentMessageRequest = Type.Object({
    response: Type.String({ minLength: 1 }),
})
export type ReplyAgentMessageRequest = Static<typeof ReplyAgentMessageRequest>

export const ListAgentMessagesRequest = Type.Object({
    status: Type.Optional(Type.Enum(AgentMessageStatus)),
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
})
export type ListAgentMessagesRequest = Static<typeof ListAgentMessagesRequest>
