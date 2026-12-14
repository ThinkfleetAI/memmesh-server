import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { DataSchemaField } from './chatbot-tool'

export enum ChatbotConversationStatus {
    ACTIVE = 'ACTIVE',
    ARCHIVED = 'ARCHIVED',
}

export enum ChatbotAttachmentType {
    IMAGE = 'image',
    VOICE = 'voice',
    VIDEO = 'video',
    DOCUMENT = 'document',
}

export const ChatbotAttachment = Type.Object({
    type: Type.Enum(ChatbotAttachmentType),
    fileId: Type.String(),
    mimeType: Type.String(),
    fileName: Type.Optional(Type.String()),
    durationMs: Type.Optional(Type.Number()),
    transcription: Type.Optional(Type.String()),
    extractedContext: Type.Optional(Type.String()),
})
export type ChatbotAttachment = Static<typeof ChatbotAttachment>

export const ChatbotToolStep = Type.Object({
    toolName: Type.String(),
    displayName: Type.Optional(Type.String()),
    status: Type.Union([Type.Literal('done'), Type.Literal('error')]),
    category: Type.Optional(Type.String()),
    durationMs: Type.Optional(Type.Number()),
    preview: Type.Optional(Type.String()),
})
export type ChatbotToolStep = Static<typeof ChatbotToolStep>

export const ChatbotMessage = Type.Object({
    role: Type.Union([Type.Literal('user'), Type.Literal('assistant'), Type.Literal('tool')]),
    content: Type.String(),
    toolCallId: Type.Optional(Type.String()),
    toolName: Type.Optional(Type.String()),
    toolInput: Type.Optional(Type.Unknown()),
    timestamp: Type.String(),
    attachments: Type.Optional(Type.Array(ChatbotAttachment)),
    steps: Type.Optional(Type.Array(ChatbotToolStep)),
})
export type ChatbotMessage = Static<typeof ChatbotMessage>

export const ConversationSummary = Type.Object({
    keyDecisions: Type.Array(Type.String()),
    openTasks: Type.Array(Type.String()),
    userPreferences: Type.Array(Type.String()),
    importantToolResults: Type.Array(Type.String()),
    version: Type.Number(),
    lastMessageIndex: Type.Number(),
})
export type ConversationSummary = Static<typeof ConversationSummary>

export const ChatbotConversation = Type.Object({
    ...BaseModelSchema,
    chatbotId: ApId,
    sessionId: Type.String(),
    messages: Type.Array(ChatbotMessage),
    collectedData: Nullable(Type.Unknown()),
    status: Type.Enum(ChatbotConversationStatus),
    inputTokens: Type.Number(),
    outputTokens: Type.Number(),
    totalTokens: Type.Number(),
    estimatedCostUsd: Type.Number(),
    summary: Type.Optional(ConversationSummary),
})
export type ChatbotConversation = Static<typeof ChatbotConversation>

export const ChatbotFormSubmission = Type.Object({
    toolId: Type.String(),
    data: Type.Record(Type.String(), Type.Unknown()),
})
export type ChatbotFormSubmission = Static<typeof ChatbotFormSubmission>

export const SendChatbotMessageRequest = Type.Object({
    sessionId: Type.Optional(Type.String({ minLength: 1, maxLength: 64 })),
    message: Type.String({ minLength: 1, maxLength: 32000 }),
    attachmentFileIds: Type.Optional(Type.Array(Type.String(), { maxItems: 10 })),
    formSubmission: Type.Optional(ChatbotFormSubmission),
})
export type SendChatbotMessageRequest = Static<typeof SendChatbotMessageRequest>

export const ChatbotFormRequest = Type.Object({
    toolId: Type.String(),
    displayName: Type.String(),
    description: Type.Optional(Type.String()),
    schema: Type.Array(DataSchemaField),
})
export type ChatbotFormRequest = Static<typeof ChatbotFormRequest>

export const ChatbotMessageResponse = Type.Object({
    role: Type.Literal('assistant'),
    content: Type.String(),
    // Tool steps the agent fired during this turn. Already returned
    // by the /agent-chat handler; declaring it here so the response
    // schema matches the wire shape and clients can render the
    // tool-call timeline (Test Simulator, position-chat-panel, etc.).
    steps: Type.Optional(Type.Array(ChatbotToolStep)),
    collectedData: Type.Optional(Type.Unknown()),
    formRequest: Type.Optional(ChatbotFormRequest),
    usage: Type.Optional(Type.Object({
        inputTokens: Type.Number(),
        outputTokens: Type.Number(),
        totalTokens: Type.Number(),
        estimatedCostUsd: Type.Number(),
    })),
})
export type ChatbotMessageResponse = Static<typeof ChatbotMessageResponse>

/**
 * Lightweight row for the operator-facing conversation history list.
 * Excludes the full `messages` payload — the detail endpoint returns
 * the full ChatbotConversation when an operator drills in.
 */
export const ChatbotConversationListRow = Type.Object({
    id: ApId,
    sessionId: Type.String(),
    status: Type.Enum(ChatbotConversationStatus),
    messageCount: Type.Integer(),
    inputTokens: Type.Integer(),
    outputTokens: Type.Integer(),
    totalTokens: Type.Integer(),
    estimatedCostUsd: Type.Number(),
    firstMessagePreview: Nullable(Type.String()),
    created: Type.String(),
    updated: Type.String(),
})
export type ChatbotConversationListRow = Static<typeof ChatbotConversationListRow>

export const ListChatbotConversationsRequest = Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200 })),
    includeTestSessions: Type.Optional(Type.Boolean()),
})
export type ListChatbotConversationsRequest = Static<typeof ListChatbotConversationsRequest>

export const ChatbotAnalyticsRange = Type.Union([
    Type.Literal('7d'),
    Type.Literal('30d'),
    Type.Literal('90d'),
])
export type ChatbotAnalyticsRange = Static<typeof ChatbotAnalyticsRange>

export const ChatbotAnalyticsReport = Type.Object({
    range: ChatbotAnalyticsRange,
    summary: Type.Object({
        totalCalls: Type.Integer(),
        completedCalls: Type.Integer(),
        failedCalls: Type.Integer(),
        successRate: Type.Number(),
        avgDurationSeconds: Type.Integer(),
        totalConversations: Type.Integer(),
        totalTokens: Type.Integer(),
        totalCostUsd: Type.Number(),
    }),
    callsByDay: Type.Array(Type.Object({
        date: Type.String(),
        total: Type.Integer(),
        completed: Type.Integer(),
        failed: Type.Integer(),
    })),
    conversationsByDay: Type.Array(Type.Object({
        date: Type.String(),
        count: Type.Integer(),
        tokens: Type.Integer(),
        costUsd: Type.Number(),
    })),
    topTools: Type.Array(Type.Object({
        toolName: Type.String(),
        displayName: Nullable(Type.String()),
        count: Type.Integer(),
        errorCount: Type.Integer(),
    })),
})
export type ChatbotAnalyticsReport = Static<typeof ChatbotAnalyticsReport>

export const ChatbotPublicConfig = Type.Object({
    id: Type.String(),
    name: Type.String(),
    greeting: Nullable(Type.String()),
    appearance: Nullable(Type.Unknown()),
})
export type ChatbotPublicConfig = Static<typeof ChatbotPublicConfig>
