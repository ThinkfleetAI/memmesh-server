import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { AgentHandbook } from './agent-handbook'
import { ChatbotTool } from './chatbot-tool'
import { TemplateVariable } from './template-variables'
import { GptEmbedSettings } from '../gpt-builder'

export enum ChatbotStatus {
    ENABLED = 'ENABLED',
    DISABLED = 'DISABLED',
}

export enum ChatbotVisibilityStatus {
    PUBLIC = 'PUBLIC',
    PRIVATE = 'PRIVATE',
}

export enum ChatbotAiProvider {
    OPENAI = 'openai',
    ANTHROPIC = 'anthropic',
    GROQ = 'groq',
    DEEPSEEK = 'deepseek',
    TOGETHER = 'together',
    PERPLEXITY = 'perplexity',
    MOONSHOT = 'moonshot',
    XAI = 'xai',
}

export enum DelegationTraceStatus {
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED',
}

export enum ChatbotType {
    CHATBOT = 'CHATBOT',
    AGENT = 'AGENT',
}

export enum ChatbotWorkerRuntime {
    CLOUD = 'cloud',
    WORKER = 'worker',
}

export enum VoiceProvider {
    DEEPGRAM = 'deepgram',
    ELEVENLABS = 'elevenlabs',
    OPENAI = 'openai',
}

export const VoiceConfig = Type.Object({
    provider: Type.Enum(VoiceProvider),
    voiceId: Type.String(),
    speed: Type.Optional(Type.Number({ minimum: 0.5, maximum: 2.0 })),
    language: Type.Optional(Type.String()),
    /**
     * Deepgram endpointing window in ms — how long of silence after
     * speech before the STT declares a final transcript. Shorter feels
     * more responsive (~150ms) but risks cutting off slow speakers;
     * longer is safer (~400ms) but adds perceived latency. Default
     * 150ms tuned for natural conversational pacing.
     */
    endpointingMs: Type.Optional(Type.Number({ minimum: 50, maximum: 800 })),
})
export type VoiceConfig = Static<typeof VoiceConfig>

export const ChatbotAppearance = Type.Object({
    primaryColor: Type.Optional(Type.String()),
    avatarUrl: Type.Optional(Type.String()),
    customCss: Type.Optional(Type.String()),
})
export type ChatbotAppearance = Static<typeof ChatbotAppearance>

export const Chatbot = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    name: Type.String(),
    description: Nullable(Type.String()),
    systemPrompt: Type.String(),
    aiProvider: Type.Enum(ChatbotAiProvider),
    modelName: Type.String(),
    connectionId: Nullable(Type.String()),
    greeting: Nullable(Type.String()),
    appearance: Nullable(ChatbotAppearance),
    status: Type.Enum(ChatbotStatus),
    visibilityStatus: Type.Enum(ChatbotVisibilityStatus),
    allowedEmbedOrigins: Nullable(Type.Array(Type.String())),
    embedHmacRequired: Type.Optional(Type.Boolean()),
    advancedFlowId: Nullable(Type.String()),
    metadata: Nullable(Type.Unknown()),
    type: Type.Enum(ChatbotType),
    personaId: Nullable(Type.String()),
    // Agent-specific fields
    temperature: Type.Optional(Type.Number()),
    maxTokens: Type.Optional(Type.Number()),
    maxSteps: Type.Optional(Type.Number()),
    contextWindow: Type.Optional(Type.Number()),
    platformId: Type.Optional(Type.String()),
    workerRuntime: Type.Optional(Type.Enum(ChatbotWorkerRuntime)),
    reasoningMode: Type.Optional(Type.Boolean()),
    // Heartbeat fields
    heartbeatEnabled: Type.Optional(Type.Boolean()),
    heartbeatIntervalMinutes: Type.Optional(Type.Number()),
    heartbeatPrompt: Type.Optional(Nullable(Type.String())),
    heartbeatActiveHoursStart: Type.Optional(Nullable(Type.String())),
    heartbeatActiveHoursEnd: Type.Optional(Nullable(Type.String())),
    heartbeatTimezone: Type.Optional(Type.String()),
    heartbeatTargetChannelId: Type.Optional(Nullable(Type.String())),
    // Voice configuration
    voiceEnabled: Type.Optional(Type.Boolean()),
    voiceConfig: Type.Optional(Nullable(VoiceConfig)),
    // Self-reflection
    reflectionEnabled: Type.Optional(Type.Boolean()),
    reflectionDepth: Type.Optional(Type.Number()),
    // Per-agent tool restrictions (Shield governance)
    allowedToolNames: Type.Optional(Nullable(Type.Array(Type.String()))),
    blockedToolNames: Type.Optional(Nullable(Type.Array(Type.String()))),
    // GPT Builder fields
    slug: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    templateId: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    isPublishedGpt: Type.Optional(Type.Boolean()),
    embedSettings: Type.Optional(Type.Union([GptEmbedSettings, Type.Null()])),
    // Agent Handbook — toggle-driven prompt augmentations (Retell parity).
    // Null/undefined falls back to AGENT_HANDBOOK_DEFAULTS at read time.
    agentHandbook: Type.Optional(Nullable(AgentHandbook)),
    // Template variables — operator-defined `{{var}}` substitutions
    // applied to systemPrompt at call time. Built-ins (current_time
    // etc.) are resolved by the runtime, not stored here.
    templateVariables: Type.Optional(Nullable(Type.Array(TemplateVariable))),
    // Fallback message — what the agent says when it doesn't have a
    // tool/answer for the caller's request. Appended to systemPrompt
    // as a behavioral instruction when set.
    fallbackMessage: Type.Optional(Nullable(Type.String())),
    // Post-call webhook URL — operator-supplied endpoint that should
    // receive a JSON payload when configured events fire. Storage-
    // only today; firing is a follow-up.
    webhookUrl: Type.Optional(Nullable(Type.String())),
    // Which call lifecycle events this agent's webhook subscribes to.
    // Empty / null = none.
    webhookEvents: Type.Optional(Nullable(Type.Array(Type.String()))),
})
export type Chatbot = Static<typeof Chatbot>

export const PopulatedChatbot = Type.Composite([Chatbot, Type.Object({
    tools: Type.Array(ChatbotTool),
})])
export type PopulatedChatbot = Static<typeof PopulatedChatbot>

export const CreateChatbotRequest = Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Type.Optional(Type.String()),
    systemPrompt: Type.String({ minLength: 1 }),
    aiProvider: Type.Enum(ChatbotAiProvider),
    modelName: Type.String({ minLength: 1 }),
    connectionId: Type.Optional(Type.String()),
    greeting: Type.Optional(Type.String()),
    appearance: Type.Optional(ChatbotAppearance),
    type: Type.Optional(Type.Enum(ChatbotType)),
    temperature: Type.Optional(Type.Number({ minimum: 0, maximum: 2 })),
    maxTokens: Type.Optional(Type.Number({ minimum: 1 })),
    maxSteps: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
    contextWindow: Type.Optional(Type.Number({ minimum: 1000 })),
    workerRuntime: Type.Optional(Type.Enum(ChatbotWorkerRuntime)),
    reasoningMode: Type.Optional(Type.Boolean()),
    voiceEnabled: Type.Optional(Type.Boolean()),
    voiceConfig: Type.Optional(VoiceConfig),
    allowedToolNames: Type.Optional(Type.Array(Type.String())),
    blockedToolNames: Type.Optional(Type.Array(Type.String())),
    personaId: Type.Optional(Type.String()),
})
export type CreateChatbotRequest = Static<typeof CreateChatbotRequest>

export const UpdateChatbotRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Nullable(Type.String()),
    systemPrompt: Type.String(),
    aiProvider: Type.Enum(ChatbotAiProvider),
    modelName: Type.String(),
    connectionId: Nullable(Type.String()),
    greeting: Nullable(Type.String()),
    appearance: Nullable(ChatbotAppearance),
    status: Type.Enum(ChatbotStatus),
    visibilityStatus: Type.Enum(ChatbotVisibilityStatus),
    allowedEmbedOrigins: Nullable(Type.Array(Type.String())),
    embedHmacRequired: Type.Boolean(),
    temperature: Type.Number({ minimum: 0, maximum: 2 }),
    maxTokens: Type.Number({ minimum: 1 }),
    maxSteps: Type.Number({ minimum: 1, maximum: 50 }),
    contextWindow: Type.Number({ minimum: 1000 }),
    workerRuntime: Type.Enum(ChatbotWorkerRuntime),
    reasoningMode: Type.Boolean(),
    heartbeatEnabled: Type.Boolean(),
    heartbeatIntervalMinutes: Type.Number({ minimum: 1 }),
    heartbeatPrompt: Nullable(Type.String()),
    heartbeatActiveHoursStart: Nullable(Type.String()),
    heartbeatActiveHoursEnd: Nullable(Type.String()),
    heartbeatTimezone: Type.String(),
    heartbeatTargetChannelId: Nullable(Type.String()),
    voiceEnabled: Type.Boolean(),
    voiceConfig: Nullable(VoiceConfig),
    reflectionEnabled: Type.Boolean(),
    reflectionDepth: Type.Number({ minimum: 1, maximum: 3 }),
    allowedToolNames: Nullable(Type.Array(Type.String())),
    blockedToolNames: Nullable(Type.Array(Type.String())),
    agentHandbook: Nullable(AgentHandbook),
    templateVariables: Nullable(Type.Array(TemplateVariable)),
    fallbackMessage: Nullable(Type.String()),
    webhookUrl: Nullable(Type.String()),
    webhookEvents: Nullable(Type.Array(Type.String())),
}))
export type UpdateChatbotRequest = Static<typeof UpdateChatbotRequest>
