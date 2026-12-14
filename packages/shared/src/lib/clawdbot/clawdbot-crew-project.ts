import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

// ── Enums ──

export enum CrewProjectStatus {
    ACTIVE = 'active',
    PAUSED = 'paused',
    COMPLETED = 'completed',
    ARCHIVED = 'archived',
}

export enum BoardTaskStatus {
    OPEN = 'open',
    IN_PROGRESS = 'in_progress',
    DELIVERED = 'delivered',
    DONE = 'done',
}

export enum BoardTaskPriority {
    LOW = 'low',
    MEDIUM = 'medium',
    HIGH = 'high',
    URGENT = 'urgent',
}

export enum BoardTaskExecutionStatus {
    IDLE = 'idle',
    QUEUED = 'queued',
    RUNNING = 'running',
    COMPLETED = 'completed',
    FAILED = 'failed',
    BLOCKED = 'blocked',
}

export enum ColumnModelTier {
    AUTO = 'auto',
    FAST = 'fast',
    BALANCED = 'balanced',
    POWERFUL = 'powerful',
}

export enum FlowHookTrigger {
    ON_ENTRY = 'on_entry',
    ON_EXIT = 'on_exit',
}

export const BoardColumnFlowHook = Type.Object({
    id: Type.String(),
    flowId: Type.String(),
    trigger: Type.Enum(FlowHookTrigger),
    enabled: Type.Boolean(),
})
export type BoardColumnFlowHook = Static<typeof BoardColumnFlowHook>

// ── Column Rule Types ──

export enum ColumnRuleTrigger {
    ON_ENTRY = 'on_entry',
    ON_EXIT = 'on_exit',
}

export enum ColumnRuleType {
    GIT_PULL_REPO = 'git_pull_repo',
    GIT_CREATE_BRANCH = 'git_create_branch',
    CUSTOM_INSTRUCTION = 'custom_instruction',
    REQUIRE_PR = 'require_pr',
    REQUIRE_DELIVERABLES = 'require_deliverables',
    REQUIRE_ATTACHMENT = 'require_attachment',
    REQUIRE_OUTCOMES_COMPLETE = 'require_outcomes_complete',
    CUSTOM_CHECK = 'custom_check',
}

export const ColumnRule = Type.Object({
    id: Type.String(),
    trigger: Type.Enum(ColumnRuleTrigger),
    type: Type.Enum(ColumnRuleType),
    label: Type.String(),
    config: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    enabled: Type.Boolean(),
})
export type ColumnRule = Static<typeof ColumnRule>

// ── Entity Types ──

export const CrewProject = Type.Object({
    ...BaseModelSchema,
    crewId: ApId,
    orgPositionId: Nullable(Type.String()),
    name: Type.String(),
    description: Nullable(Type.String()),
    status: Type.Enum(CrewProjectStatus),
    createdBy: Type.String(),
})
export type CrewProject = Static<typeof CrewProject>

export const ProjectBoardColumn = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    name: Type.String(),
    description: Nullable(Type.String()),
    position: Type.Number(),
    color: Nullable(Type.String()),
    icon: Nullable(Type.String()),
    ownerChatbotId: Nullable(Type.String()),
    prompt: Nullable(Type.String()),
    expectedOutput: Nullable(Type.String()),
    requiredOutcomes: Nullable(Type.Unknown()),
    statusMapping: Nullable(Type.String()),
    rules: Nullable(Type.Array(ColumnRule)),
    flowHooks: Nullable(Type.Array(BoardColumnFlowHook)),
    modelTier: Type.Enum(ColumnModelTier),
    isDefault: Type.Boolean(),
})
export type ProjectBoardColumn = Static<typeof ProjectBoardColumn>

export const CrewProjectTask = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    columnId: Nullable(Type.String()),
    title: Type.String(),
    description: Nullable(Type.String()),
    assignedChatbotId: Nullable(Type.String()),
    status: Type.Enum(BoardTaskStatus),
    priority: Type.Enum(BoardTaskPriority),
    position: Type.Number(),
    deliverables: Nullable(Type.String()),
    createdBy: Type.String(),
    externalSource: Nullable(Type.String()),
    externalId: Nullable(Type.String()),
    externalUrl: Nullable(Type.String()),
    lastSyncedAt: Nullable(Type.String()),
    executionStatus: Type.Enum(BoardTaskExecutionStatus),
    executionSessionId: Nullable(Type.String()),
    executionStartedAt: Nullable(Type.String()),
    executionCompletedAt: Nullable(Type.String()),
    executionError: Nullable(Type.String()),
    executionAttempts: Type.Number(),
    inputTokens: Type.Number(),
    outputTokens: Type.Number(),
    totalTokens: Type.Number(),
    estimatedCostUsd: Type.Number(),
    modelUsed: Nullable(Type.String()),
})
export type CrewProjectTask = Static<typeof CrewProjectTask>

export const TaskColumnLog = Type.Object({
    id: Type.String(),
    created: Type.String(),
    taskId: Type.String(),
    projectId: Type.String(),
    fromColumnId: Nullable(Type.String()),
    toColumnId: Type.String(),
    movedByUserId: Nullable(Type.String()),
    moveType: Type.String(),
    notes: Nullable(Type.String()),
})
export type TaskColumnLog = Static<typeof TaskColumnLog>

// ── Board Response (full board with columns + tasks) ──

export const BoardColumnWithTasks = Type.Object({
    ...ProjectBoardColumn.properties,
    tasks: Type.Array(CrewProjectTask),
})
export type BoardColumnWithTasks = Static<typeof BoardColumnWithTasks>

export const ProjectBoardResponse = Type.Object({
    project: CrewProject,
    columns: Type.Array(BoardColumnWithTasks),
    integrations: Type.Optional(Type.Array(Type.Object({
        id: Type.String(),
        integrationType: Type.String(),
        config: Type.Unknown(),
        syncDirection: Type.String(),
        enabled: Type.Boolean(),
        lastSyncAt: Nullable(Type.String()),
        lastSyncStatus: Nullable(Type.String()),
        lastSyncError: Nullable(Type.String()),
    }))),
    repositories: Type.Optional(Type.Array(Type.Object({
        id: Type.String(),
        name: Type.String(),
        provider: Type.String(),
        repoUrl: Type.String(),
        defaultBranch: Type.String(),
    }))),
})
export type ProjectBoardResponse = Static<typeof ProjectBoardResponse>

// ── Requests ──

export const CreateCrewProjectRequest = Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Type.Optional(Type.String()),
    templateKey: Type.Optional(Type.String()),
})
export type CreateCrewProjectRequest = Static<typeof CreateCrewProjectRequest>

export const UpdateCrewProjectRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Nullable(Type.String()),
    status: Type.Enum(CrewProjectStatus),
}))
export type UpdateCrewProjectRequest = Static<typeof UpdateCrewProjectRequest>

export const CreateBoardColumnRequest = Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Type.Optional(Type.String()),
    color: Type.Optional(Type.String()),
    icon: Type.Optional(Type.String()),
    ownerChatbotId: Type.Optional(Type.String()),
    prompt: Type.Optional(Type.String()),
    expectedOutput: Type.Optional(Type.String()),
    requiredOutcomes: Type.Optional(Type.Array(Type.Object({ name: Type.String() }))),
    statusMapping: Type.Optional(Type.String()),
    rules: Type.Optional(Type.Array(ColumnRule)),
    flowHooks: Type.Optional(Type.Array(BoardColumnFlowHook)),
    modelTier: Type.Optional(Type.Enum(ColumnModelTier)),
})
export type CreateBoardColumnRequest = Static<typeof CreateBoardColumnRequest>

export const UpdateBoardColumnRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Nullable(Type.String()),
    color: Nullable(Type.String()),
    icon: Nullable(Type.String()),
    ownerChatbotId: Nullable(Type.String()),
    prompt: Nullable(Type.String()),
    expectedOutput: Nullable(Type.String()),
    requiredOutcomes: Nullable(Type.Array(Type.Object({ name: Type.String() }))),
    statusMapping: Nullable(Type.String()),
    rules: Nullable(Type.Array(ColumnRule)),
    flowHooks: Nullable(Type.Array(BoardColumnFlowHook)),
    modelTier: Type.Optional(Type.Enum(ColumnModelTier)),
}))
export type UpdateBoardColumnRequest = Static<typeof UpdateBoardColumnRequest>

export const ReorderColumnsRequest = Type.Object({
    columnIds: Type.Array(Type.String(), { minItems: 1 }),
})
export type ReorderColumnsRequest = Static<typeof ReorderColumnsRequest>

export const CreateBoardTaskRequest = Type.Object({
    title: Type.String({ minLength: 1 }),
    description: Type.Optional(Type.String()),
    assignedChatbotId: Type.Optional(Type.String()),
    priority: Type.Optional(Type.Enum(BoardTaskPriority)),
    columnId: Type.Optional(Type.String()),
})
export type CreateBoardTaskRequest = Static<typeof CreateBoardTaskRequest>

export const UpdateBoardTaskRequest = Type.Partial(Type.Object({
    title: Type.String({ minLength: 1 }),
    description: Nullable(Type.String()),
    assignedChatbotId: Nullable(Type.String()),
    priority: Type.Enum(BoardTaskPriority),
    deliverables: Nullable(Type.String()),
}))
export type UpdateBoardTaskRequest = Static<typeof UpdateBoardTaskRequest>

export const MoveTaskRequest = Type.Object({
    columnId: Type.String({ minLength: 1 }),
    position: Type.Optional(Type.Number({ minimum: 0 })),
    force: Type.Optional(Type.Boolean()),
})
export type MoveTaskRequest = Static<typeof MoveTaskRequest>

export const RunBoardTaskRequest = Type.Object({
    force: Type.Optional(Type.Boolean()),
})
export type RunBoardTaskRequest = Static<typeof RunBoardTaskRequest>

export const UpdateBoardColumnRequest_FlowHooks = Type.Partial(Type.Object({
    flowHooks: Nullable(Type.Array(BoardColumnFlowHook)),
}))

export const BoardTaskExecutionResponse = Type.Object({
    taskId: Type.String(),
    executionStatus: Type.Enum(BoardTaskExecutionStatus),
    executionSessionId: Nullable(Type.String()),
    executionStartedAt: Nullable(Type.String()),
    executionCompletedAt: Nullable(Type.String()),
    executionError: Nullable(Type.String()),
    executionAttempts: Type.Number(),
    chatbotId: Nullable(Type.String()),
})
export type BoardTaskExecutionResponse = Static<typeof BoardTaskExecutionResponse>
