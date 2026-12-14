import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { McpAuthConfig, McpProtocol } from '../agents/tools'

export enum ChatbotToolType {
    PIECE = 'PIECE',
    FLOW = 'FLOW',
    MCP = 'MCP',
    DATA_SCHEMA = 'DATA_SCHEMA',
    KNOWLEDGE_BASE = 'KNOWLEDGE_BASE',
    COMPOSIO_ACTION = 'COMPOSIO_ACTION',
    BUILT_IN_MCP = 'BUILT_IN_MCP',
    /** Voice-channel control tools — only meaningful on a live call.
     *  Use the signal-return pattern: executor returns
     *  `{ endCall: true }` or `{ transferToNumber: '+1...' }`,
     *  agent-execution-engine surfaces those on the response object,
     *  voice-stream-handler reads them and acts via Twilio. */
    END_CALL = 'END_CALL',
    TRANSFER_CALL = 'TRANSFER_CALL',
    /** Send an SMS to the active caller mid-call. Same signal-return
     *  pattern: executor returns `{ sendInCallSms: '...' }`, the
     *  voice-stream-handler resolves the caller's `fromNumber` from
     *  the active session and POSTs to Twilio's Messages API using
     *  the platform subaccount credentials. */
    IN_CALL_SMS = 'IN_CALL_SMS',
}

export enum DataSchemaFieldType {
    TEXT = 'TEXT',
    NUMBER = 'NUMBER',
    BOOLEAN = 'BOOLEAN',
    DATE = 'DATE',
    EMAIL = 'EMAIL',
    PHONE = 'PHONE',
    URL = 'URL',
    SELECT = 'SELECT',
}

export const DataSchemaField = Type.Object({
    name: Type.String(),
    displayName: Type.String(),
    type: Type.Enum(DataSchemaFieldType),
    description: Type.Optional(Type.String()),
    required: Type.Boolean({ default: false }),
    options: Type.Optional(Type.Array(Type.String())),
})
export type DataSchemaField = Static<typeof DataSchemaField>

export const ChatbotTool = Type.Object({
    ...BaseModelSchema,
    chatbotId: ApId,
    projectId: ApId,
    type: Type.Enum(ChatbotToolType),
    displayName: Type.String(),
    description: Nullable(Type.String()),
    enabled: Type.Boolean({ default: true }),
    // PIECE fields
    pieceName: Nullable(Type.String()),
    pieceVersion: Nullable(Type.String()),
    actionName: Nullable(Type.String()),
    connectionId: Nullable(Type.String()),
    shadowFlowId: Nullable(Type.String()),
    // FLOW fields
    flowId: Nullable(Type.String()),
    // MCP fields
    mcpServerUrl: Nullable(Type.String()),
    mcpProtocol: Nullable(Type.String()),
    mcpAuthConfig: Nullable(Type.Unknown()),
    // DATA_SCHEMA fields
    dataSchema: Nullable(Type.Array(DataSchemaField)),
    // KNOWLEDGE_BASE fields
    knowledgeBaseIds: Nullable(Type.Array(Type.String())),
    topK: Nullable(Type.Number()),
    similarityThreshold: Nullable(Type.Number()),
    // COMPOSIO_ACTION fields
    composioIntegrationId: Nullable(Type.String()),
    composioActionId: Nullable(Type.String()),
    // BUILT_IN_MCP fields
    builtInToolName: Nullable(Type.String()),
})
export type ChatbotTool = Static<typeof ChatbotTool>

export const AddChatbotPieceToolRequest = Type.Object({
    pieceName: Type.String(),
    pieceVersion: Type.String(),
    actionName: Type.String(),
    connectionId: Type.Optional(Type.String()),
    displayName: Type.Optional(Type.String()),
})
export type AddChatbotPieceToolRequest = Static<typeof AddChatbotPieceToolRequest>

export const AddChatbotFlowToolRequest = Type.Object({
    flowId: Type.String(),
    displayName: Type.Optional(Type.String()),
    description: Type.Optional(Type.String()),
})
export type AddChatbotFlowToolRequest = Static<typeof AddChatbotFlowToolRequest>

export const AddChatbotMcpToolRequest = Type.Object({
    displayName: Type.String(),
    url: Type.String(),
    protocol: Type.Enum(McpProtocol),
    authConfig: McpAuthConfig,
    description: Type.Optional(Type.String()),
})
export type AddChatbotMcpToolRequest = Static<typeof AddChatbotMcpToolRequest>

export const AddChatbotDataSchemaToolRequest = Type.Object({
    displayName: Type.String(),
    description: Type.Optional(Type.String()),
    dataSchema: Type.Array(DataSchemaField),
})
export type AddChatbotDataSchemaToolRequest = Static<typeof AddChatbotDataSchemaToolRequest>

export const AddChatbotKnowledgeBaseToolRequest = Type.Object({
    displayName: Type.String(),
    description: Type.Optional(Type.String()),
    knowledgeBaseIds: Type.Array(Type.String(), { minItems: 1 }),
    topK: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    similarityThreshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
})
export type AddChatbotKnowledgeBaseToolRequest = Static<typeof AddChatbotKnowledgeBaseToolRequest>

export const AddChatbotComposioToolRequest = Type.Object({
    composioIntegrationId: Type.String(),
    composioActionId: Type.String(),
    displayName: Type.String(),
    description: Type.Optional(Type.String()),
})
export type AddChatbotComposioToolRequest = Static<typeof AddChatbotComposioToolRequest>

export const AddChatbotBuiltInMcpToolRequest = Type.Object({
    builtInToolName: Type.String(),
    displayName: Type.String(),
    description: Type.Optional(Type.String()),
    pieceName: Type.Optional(Type.String()),
    connectionId: Type.Optional(Type.String()),
})
export type AddChatbotBuiltInMcpToolRequest = Static<typeof AddChatbotBuiltInMcpToolRequest>

/**
 * Voice-channel control tool — END_CALL or TRANSFER_CALL.
 * Both tool kinds share the same request shape (just a label and an
 * optional LLM-facing description override) since the runtime
 * behavior is fixed per kind, not per tool instance.
 */
export const AddChatbotVoiceControlToolRequest = Type.Object({
    kind: Type.Union([
        Type.Literal(ChatbotToolType.END_CALL),
        Type.Literal(ChatbotToolType.TRANSFER_CALL),
        Type.Literal(ChatbotToolType.IN_CALL_SMS),
    ]),
    displayName: Type.String(),
    description: Type.Optional(Type.String()),
})
export type AddChatbotVoiceControlToolRequest = Static<typeof AddChatbotVoiceControlToolRequest>

export const UpdateChatbotToolRequest = Type.Partial(Type.Object({
    displayName: Type.String(),
    description: Nullable(Type.String()),
    enabled: Type.Boolean(),
    connectionId: Nullable(Type.String()),
    pieceName: Nullable(Type.String()),
    dataSchema: Type.Array(DataSchemaField),
}))
export type UpdateChatbotToolRequest = Static<typeof UpdateChatbotToolRequest>
