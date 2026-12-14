import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'

// ── Runner Registration ──────────────────────────────────────────────

export enum AgentRunnerStatus {
    ONLINE = 'online',
    OFFLINE = 'offline',
    BUSY = 'busy',
}

export const AgentRunner = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    platformId: Type.String(),
    userId: Type.String(),
    name: Type.String(),
    status: Type.Enum(AgentRunnerStatus),
    machineId: Type.String(),
    os: Type.String(),
    version: Type.String(),
    capabilities: Type.Array(Type.String()),
    acceptedPersonaIds: Type.Array(Type.String()),
    projectPersonaOverrides: Type.Record(Type.String(), Type.Array(Type.String())),
    maxConcurrentTasks: Type.Number(),
    activeTaskCount: Type.Number(),
    lastHeartbeatAt: Nullable(Type.String()),
    licenseKey: Nullable(Type.String()),
})
export type AgentRunner = Static<typeof AgentRunner>

export const RegisterAgentRunnerRequest = Type.Object({
    name: Type.String(),
    machineId: Type.String(),
    os: Type.String(),
    version: Type.String(),
    capabilities: Type.Optional(Type.Array(Type.String())),
    acceptedPersonaIds: Type.Optional(Type.Array(Type.String())),
    projectPersonaOverrides: Type.Optional(Type.Record(Type.String(), Type.Array(Type.String()))),
    maxConcurrentTasks: Type.Optional(Type.Number()),
    licenseKey: Type.Optional(Type.String()),
})
export type RegisterAgentRunnerRequest = Static<typeof RegisterAgentRunnerRequest>

export const UpdateAgentRunnerRequest = Type.Object({
    name: Type.Optional(Type.String()),
    maxConcurrentTasks: Type.Optional(Type.Number()),
    capabilities: Type.Optional(Type.Array(Type.String())),
    acceptedPersonaIds: Type.Optional(Type.Array(Type.String())),
    projectPersonaOverrides: Type.Optional(Type.Record(Type.String(), Type.Array(Type.String()))),
})
export type UpdateAgentRunnerRequest = Static<typeof UpdateAgentRunnerRequest>

// ── Runner Tasks ─────────────────────────────────────────────────────

export enum RunnerTaskStatus {
    QUEUED = 'queued',
    ASSIGNED = 'assigned',
    RUNNING = 'running',
    COMPLETED = 'completed',
    FAILED = 'failed',
    CANCELLED = 'cancelled',
}

export enum RunnerTaskType {
    AGENT_CHAT = 'agent_chat',
    BOARD_TASK = 'board_task',
    CODE_TASK = 'code_task',
    DEVOPS_TASK = 'devops_task',
    DOCUMENT_TASK = 'document_task',
    GENERIC = 'generic',
}

export const RunnerTask = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    platformId: Type.String(),
    runnerId: Nullable(Type.String()),
    personaId: Nullable(Type.String()),
    sessionId: Nullable(Type.String()),
    userId: Type.String(),
    type: Type.Enum(RunnerTaskType),
    status: Type.Enum(RunnerTaskStatus),
    title: Type.String(),
    prompt: Type.String(),
    context: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    result: Nullable(Type.String()),
    errorMessage: Nullable(Type.String()),
    startedAt: Nullable(Type.String()),
    completedAt: Nullable(Type.String()),
    inputTokens: Type.Optional(Type.Number()),
    outputTokens: Type.Optional(Type.Number()),
})
export type RunnerTask = Static<typeof RunnerTask>

export const CreateRunnerTaskRequest = Type.Object({
    personaId: Type.Optional(Type.String()),
    type: Type.Optional(Type.Enum(RunnerTaskType)),
    title: Type.String(),
    prompt: Type.String(),
    context: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    preferredRunnerId: Type.Optional(Type.String()),
})
export type CreateRunnerTaskRequest = Static<typeof CreateRunnerTaskRequest>

// ── WebSocket Protocol ───────────────────────────────────────────────

export enum RunnerSocketEvent {
    // Server → Runner
    TASK_ASSIGNED = 'runner:task-assigned',
    TASK_CANCELLED = 'runner:task-cancelled',
    HEARTBEAT_REQUEST = 'runner:heartbeat-request',

    // Runner → Server
    RUNNER_CONNECT = 'runner:connect',
    RUNNER_HEARTBEAT = 'runner:heartbeat',
    TASK_ACCEPTED = 'runner:task-accepted',
    TASK_PROGRESS = 'runner:task-progress',
    TASK_COMPLETED = 'runner:task-completed',
    TASK_FAILED = 'runner:task-failed',
    TASK_OUTPUT = 'runner:task-output',
}

export const RunnerHeartbeat = Type.Object({
    runnerId: Type.String(),
    activeTaskCount: Type.Number(),
    cpuUsage: Type.Optional(Type.Number()),
    memoryUsage: Type.Optional(Type.Number()),
    timestamp: Type.String(),
})
export type RunnerHeartbeat = Static<typeof RunnerHeartbeat>

export const RunnerTaskAssignment = Type.Object({
    taskId: Type.String(),
    personaId: Nullable(Type.String()),
    personaName: Type.Optional(Type.String()),
    personaSystemPrompt: Type.Optional(Type.String()),
    type: Type.Enum(RunnerTaskType),
    title: Type.String(),
    prompt: Type.String(),
    context: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    tools: Type.Optional(Type.Array(Type.String())),
})
export type RunnerTaskAssignment = Static<typeof RunnerTaskAssignment>

export const RunnerTaskResult = Type.Object({
    taskId: Type.String(),
    runnerId: Type.String(),
    status: Type.Union([
        Type.Literal(RunnerTaskStatus.COMPLETED),
        Type.Literal(RunnerTaskStatus.FAILED),
    ]),
    result: Type.Optional(Type.String()),
    errorMessage: Type.Optional(Type.String()),
    inputTokens: Type.Optional(Type.Number()),
    outputTokens: Type.Optional(Type.Number()),
})
export type RunnerTaskResult = Static<typeof RunnerTaskResult>

export const RunnerTaskProgressUpdate = Type.Object({
    taskId: Type.String(),
    runnerId: Type.String(),
    output: Type.String(),
    toolName: Type.Optional(Type.String()),
    toolStatus: Type.Optional(Type.Union([Type.Literal('running'), Type.Literal('done'), Type.Literal('error')])),
})
export type RunnerTaskProgressUpdate = Static<typeof RunnerTaskProgressUpdate>
