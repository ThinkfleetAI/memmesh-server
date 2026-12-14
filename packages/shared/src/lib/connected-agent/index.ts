import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import {
    AgentConnectionStatus,
    AgentConnectionType,
    RuntimeAgentTool,
    FallbackStrategy,
    RuntimeType,
} from './connected-agent-types'

export {
    RuntimeAgentTool,
    AgentConnectionType,
    AgentConnectionStatus,
    RuntimeType,
    FallbackStrategy,
} from './connected-agent-types'

// ── ConnectedAgent ───────────────────────────────────────────────────

export const ConnectedAgent = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    positionId: Nullable(Type.String()),
    name: Type.String(),
    agentTool: Type.Enum(RuntimeAgentTool),
    connectionType: Type.Enum(AgentConnectionType),
    status: Type.Enum(AgentConnectionStatus),
    lastHeartbeatAt: Nullable(Type.String()),
    capabilities: Type.Array(Type.String()),
    metadata: Nullable(Type.Unknown()),
    token: Type.String(),
})
export type ConnectedAgent = Static<typeof ConnectedAgent>

export const RegisterAgentRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 256 }),
    agentTool: Type.Enum(RuntimeAgentTool),
    connectionType: Type.Enum(AgentConnectionType),
    positionId: Type.Optional(Nullable(ApId)),
    capabilities: Type.Optional(Type.Array(Type.String())),
    metadata: Type.Optional(Type.Unknown()),
})
export type RegisterAgentRequest = Static<typeof RegisterAgentRequest>

export const UpdateConnectedAgentRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 256 }),
    positionId: Nullable(ApId),
    capabilities: Type.Array(Type.String()),
    metadata: Type.Unknown(),
}))
export type UpdateConnectedAgentRequest = Static<typeof UpdateConnectedAgentRequest>

// ── Runtime Config (stored as JSON on OrgPosition) ───────────────────

export const PositionRuntimeConfig = Type.Object({
    runtimeType: Type.Enum(RuntimeType),
    agentTool: Type.Enum(RuntimeAgentTool),
    fallbackStrategy: Type.Enum(FallbackStrategy),
    runnerId: Type.Optional(Nullable(Type.String())),
    sandboxImage: Type.Optional(Nullable(Type.String())),
    sandboxCpu: Type.Optional(Nullable(Type.Number())),
    sandboxMemory: Type.Optional(Nullable(Type.Number())),
    customEndpoint: Type.Optional(Nullable(Type.String())),
})
export type PositionRuntimeConfig = Static<typeof PositionRuntimeConfig>

// ── MCP Task Protocol ────────────────────────────────────────────────

export const OrgTaskStatus = Type.Union([
    Type.Literal('queued'),
    Type.Literal('assigned'),
    Type.Literal('in_progress'),
    Type.Literal('completed'),
    Type.Literal('failed'),
])
export type OrgTaskStatus = Static<typeof OrgTaskStatus>

export const OrgAgentTask = Type.Object({
    id: Type.String(),
    positionId: Type.String(),
    goalId: Nullable(Type.String()),
    title: Type.String(),
    description: Nullable(Type.String()),
    status: OrgTaskStatus,
    context: Nullable(Type.String()),
    assignedAgentId: Nullable(Type.String()),
    result: Nullable(Type.String()),
    tokenUsage: Type.Optional(Type.Object({
        inputTokens: Type.Number(),
        outputTokens: Type.Number(),
        costCents: Type.Number(),
        model: Type.String(),
        provider: Type.String(),
    })),
    createdAt: Type.String(),
    completedAt: Nullable(Type.String()),
})
export type OrgAgentTask = Static<typeof OrgAgentTask>

export const SubmitTaskResultRequest = Type.Object({
    taskId: Type.String(),
    result: Type.String(),
    status: Type.Union([Type.Literal('completed'), Type.Literal('failed')]),
    tokenUsage: Type.Optional(Type.Object({
        inputTokens: Type.Number(),
        outputTokens: Type.Number(),
        costCents: Type.Number(),
        model: Type.String(),
        provider: Type.String(),
    })),
})
export type SubmitTaskResultRequest = Static<typeof SubmitTaskResultRequest>
