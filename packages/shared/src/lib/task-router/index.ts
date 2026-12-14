import { Static, Type } from '@sinclair/typebox'

export enum TaskComplexity {
    SIMPLE = 'simple',
    MEDIUM = 'medium',
    COMPLEX = 'complex',
}

export enum TaskType {
    ONE_TIME = 'one_time',
    RECURRING = 'recurring',
    AUTOMATION = 'automation',
}

export enum DispatchSource {
    WEB = 'web',
    DESKTOP = 'desktop',
}

export const ClassifyTaskRequest = Type.Object({
    message: Type.String({ minLength: 1, maxLength: 5000 }),
})
export type ClassifyTaskRequest = Static<typeof ClassifyTaskRequest>

export const ClassifyTaskResponse = Type.Object({
    title: Type.String(),
    personaId: Type.String(),
    personaName: Type.String(),
    personaDescription: Type.String(),
    personaCategory: Type.String(),
    personaIcon: Type.String(),
    needsCrew: Type.Boolean(),
    crewPersonas: Type.Array(Type.Object({
        id: Type.String(),
        name: Type.String(),
        description: Type.String(),
    })),
    complexity: Type.Enum(TaskComplexity),
    taskType: Type.Enum(TaskType),
})
export type ClassifyTaskResponse = Static<typeof ClassifyTaskResponse>

export const DispatchTaskRequest = Type.Object({
    personaId: Type.String({ minLength: 1 }),
    message: Type.String({ minLength: 1 }),
    attachmentFileIds: Type.Optional(Type.Array(Type.String())),
    source: Type.Optional(Type.Enum(DispatchSource)),
})
export type DispatchTaskRequest = Static<typeof DispatchTaskRequest>

export const DispatchTaskResponse = Type.Object({
    agentId: Type.String(),
    sessionId: Type.String(),
    personaName: Type.String(),
    dispatchTarget: Type.Optional(Type.String()),
})
export type DispatchTaskResponse = Static<typeof DispatchTaskResponse>

export const HomeFeedConnectedService = Type.Object({
    id: Type.String(),
    displayName: Type.String(),
    pieceName: Type.String(),
})
export type HomeFeedConnectedService = Static<typeof HomeFeedConnectedService>

export const HomeFeedRecentSession = Type.Object({
    sessionId: Type.String(),
    agentId: Type.String(),
    agentName: Type.String(),
    firstMessage: Type.String(),
    updatedAt: Type.String(),
    status: Type.Union([Type.Literal('running'), Type.Literal('done')]),
})
export type HomeFeedRecentSession = Static<typeof HomeFeedRecentSession>

export const HomeFeedResponse = Type.Object({
    connectedServices: Type.Array(HomeFeedConnectedService),
    recentSessions: Type.Array(HomeFeedRecentSession),
})
export type HomeFeedResponse = Static<typeof HomeFeedResponse>

export enum BriefingItemCategory {
    EMAIL = 'email',
    CALENDAR = 'calendar',
    TASK = 'task',
    INSIGHT = 'insight',
    FOLLOWUP = 'followup',
    REPORT = 'report',
    RESEARCH = 'research',
    SUGGESTION = 'suggestion',
}

export enum BriefingItemStatus {
    PENDING = 'pending',
    READY = 'ready',
    DISMISSED = 'dismissed',
    ACTED_ON = 'acted_on',
}

export const BriefingItem = Type.Object({
    id: Type.String(),
    title: Type.String(),
    description: Type.String(),
    content: Type.Optional(Type.String()),
    category: Type.Enum(BriefingItemCategory),
    status: Type.Enum(BriefingItemStatus),
    actionPrompt: Type.String(),
    priority: Type.Optional(Type.Number()),
    sourceSessionId: Type.Optional(Type.String()),
    createdAt: Type.String(),
})
export type BriefingItem = Static<typeof BriefingItem>

export const BriefingResponse = Type.Object({
    items: Type.Array(BriefingItem),
    generatedAt: Type.String(),
})
export type BriefingResponse = Static<typeof BriefingResponse>

export const ProjectBriefing = Type.Object({
    id: Type.String(),
    projectId: Type.String(),
    items: Type.Array(BriefingItem),
    generatedAt: Type.String(),
    generatedBy: Type.Optional(Type.String()),
    created: Type.String(),
    updated: Type.String(),
})
export type ProjectBriefing = Static<typeof ProjectBriefing>

export const DispatchCrewRequest = Type.Object({
    title: Type.String({ minLength: 1 }),
    personaIds: Type.Array(Type.String({ minLength: 1 }), { minItems: 1 }),
    objective: Type.String({ minLength: 1 }),
})
export type DispatchCrewRequest = Static<typeof DispatchCrewRequest>

export const DispatchCrewResponse = Type.Object({
    crewId: Type.String(),
    executionId: Type.String(),
})
export type DispatchCrewResponse = Static<typeof DispatchCrewResponse>

// ─── Synchronous Agent Ask (for pieces / MCP) ─────────────────────

export const AskAgentRequest = Type.Object({
    personaId: Type.String({ minLength: 1 }),
    prompt: Type.String({ minLength: 1, maxLength: 20000 }),
    responseFormat: Type.Optional(Type.Union([
        Type.Literal('text'),
        Type.Literal('json'),
    ])),
})
export type AskAgentRequest = Static<typeof AskAgentRequest>

export const AskAgentResponse = Type.Object({
    content: Type.String(),
    personaName: Type.String(),
    steps: Type.Number(),
    usage: Type.Optional(Type.Object({
        inputTokens: Type.Number(),
        outputTokens: Type.Number(),
        totalTokens: Type.Number(),
        estimatedCostUsd: Type.Number(),
    })),
})
export type AskAgentResponse = Static<typeof AskAgentResponse>

export const SendTaskMessageRequest = Type.Object({
    message: Type.String({ minLength: 1, maxLength: 10000 }),
    attachmentFileIds: Type.Optional(Type.Array(Type.String())),
})
export type SendTaskMessageRequest = Static<typeof SendTaskMessageRequest>

export const ListTaskHistoryRequest = Type.Object({
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 50, default: 20 })),
    cursor: Type.Optional(Type.String()),
})
export type ListTaskHistoryRequest = Static<typeof ListTaskHistoryRequest>

export const TaskSessionHistoryResponse = Type.Object({
    messages: Type.Array(Type.Object({
        role: Type.Union([Type.Literal('user'), Type.Literal('assistant')]),
        content: Type.String(),
        timestamp: Type.String(),
        attachments: Type.Optional(Type.Array(Type.Object({
            type: Type.String(),
            fileId: Type.String(),
            mimeType: Type.String(),
            fileName: Type.Optional(Type.String()),
            durationMs: Type.Optional(Type.Number()),
            transcription: Type.Optional(Type.String()),
        }))),
        steps: Type.Optional(Type.Array(Type.Object({
            toolName: Type.String(),
            displayName: Type.Optional(Type.String()),
            status: Type.Union([Type.Literal('done'), Type.Literal('error')]),
            category: Type.Optional(Type.String()),
            durationMs: Type.Optional(Type.Number()),
            preview: Type.Optional(Type.String()),
        }))),
    })),
    usage: Type.Optional(Type.Object({
        inputTokens: Type.Number(),
        outputTokens: Type.Number(),
        totalTokens: Type.Number(),
        estimatedCostUsd: Type.Number(),
    })),
})
export type TaskSessionHistoryResponse = Static<typeof TaskSessionHistoryResponse>
