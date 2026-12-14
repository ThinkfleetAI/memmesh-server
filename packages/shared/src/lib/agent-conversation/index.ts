import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

// ─── Enums ──────────────────────────────────────────────────────────────────

export enum AgentConversationType {
    CHAT = 'CHAT',
    MEETING = 'MEETING',
}

export enum AgentConversationStatus {
    ACTIVE = 'ACTIVE',
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
    CANCELLED = 'CANCELLED',
}

export enum ConversationMessageRole {
    AGENT = 'AGENT',
    SYSTEM = 'SYSTEM',
}

export enum MeetingOutcomeType {
    DECISION = 'DECISION',
    ACTION_ITEM = 'ACTION_ITEM',
    FOLLOW_UP = 'FOLLOW_UP',
    INFORMATION = 'INFORMATION',
}

// ─── Conversation ───────────────────────────────────────────────────────────

export const AgentConversation = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    platformId: Type.String(),
    type: Type.Enum(AgentConversationType),
    title: Type.String(),
    status: Type.Enum(AgentConversationStatus),
    participantPositionIds: Type.Array(Type.String()),
    initiatorPositionId: Nullable(Type.String()),
    // Meeting-specific fields
    agenda: Nullable(Type.String()),
    summary: Nullable(Type.String()),
    actionItems: Type.Optional(Type.Array(Type.Object({
        description: Type.String(),
        assigneePositionId: Nullable(Type.String()),
        dueDate: Nullable(Type.String()),
        status: Type.Optional(Type.String()),
    }))),
    scheduledAt: Nullable(Type.String()),
    startedAt: Nullable(Type.String()),
    completedAt: Nullable(Type.String()),
    maxTurns: Nullable(Type.Number()),
    totalTokensUsed: Type.Optional(Type.Number()),
})
export type AgentConversation = Static<typeof AgentConversation>

// ─── Message ────────────────────────────────────────────────────────────────

export const ConversationMessage = Type.Object({
    ...BaseModelSchema,
    conversationId: ApId,
    senderPositionId: Nullable(Type.String()),
    role: Type.Enum(ConversationMessageRole),
    content: Type.String(),
    tokenCount: Nullable(Type.Number()),
    metadata: Type.Optional(Type.Unknown()),
})
export type ConversationMessage = Static<typeof ConversationMessage>

// ─── Request / Response Types ───────────────────────────────────────────────

export const CreateAgentChatRequest = Type.Object({
    title: Type.Optional(Type.String()),
    participantPositionIds: Type.Array(Type.String(), { minItems: 2 }),
    initialMessage: Type.Optional(Type.String()),
})
export type CreateAgentChatRequest = Static<typeof CreateAgentChatRequest>

export const CreateAgentMeetingRequest = Type.Object({
    title: Type.String({ minLength: 1 }),
    participantPositionIds: Type.Array(Type.String(), { minItems: 2 }),
    agenda: Type.String({ minLength: 1 }),
    maxTurns: Type.Optional(Type.Number({ minimum: 2, maximum: 50 })),
    scheduledAt: Type.Optional(Type.String()),
})
export type CreateAgentMeetingRequest = Static<typeof CreateAgentMeetingRequest>

export const StartMeetingRequest = Type.Object({})
export type StartMeetingRequest = Static<typeof StartMeetingRequest>

export const SendConversationMessageRequest = Type.Object({
    senderPositionId: Type.String(),
    content: Type.String({ minLength: 1 }),
})
export type SendConversationMessageRequest = Static<typeof SendConversationMessageRequest>

export const ListAgentConversationsRequest = Type.Object({
    type: Type.Optional(Type.Enum(AgentConversationType)),
    status: Type.Optional(Type.Enum(AgentConversationStatus)),
    participantPositionId: Type.Optional(Type.String()),
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
})
export type ListAgentConversationsRequest = Static<typeof ListAgentConversationsRequest>

export const ListConversationMessagesRequest = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
})
export type ListConversationMessagesRequest = Static<typeof ListConversationMessagesRequest>

// ─── Populated types for frontend ──────────────────────────────────────────

export const MeetingOutcome = Type.Object({
    type: Type.Enum(MeetingOutcomeType),
    description: Type.String(),
    assigneePositionId: Nullable(Type.String()),
    dueDate: Nullable(Type.String()),
})
export type MeetingOutcome = Static<typeof MeetingOutcome>
