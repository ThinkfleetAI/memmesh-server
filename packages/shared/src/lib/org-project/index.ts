import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import {
    IntegrationProvider,
    OrgProjectKind,
    OrgProjectStatus,
    OrgProjectTaskPriority,
    OrgProjectTaskStatus,
    RepositoryProvider,
    OrgSyncDirection,
    TransitionDecision,
} from './org-project-types'

export {
    OrgProjectStatus,
    OrgProjectKind,
    OrgProjectTaskPriority,
    OrgProjectTaskStatus,
    IntegrationProvider,
    RepositoryProvider,
    OrgSyncDirection,
    TransitionDecision,
} from './org-project-types'

// ── Stage-gated workflow shapes ──────────────────────────────────────
//
// Each board column is a "workstation" with an owner position responsible
// for moving work into it. Acceptance criteria + expected deliverables
// define what "done for this stage" means; transitions are validated by
// the receiving column's owner agent before they're allowed.

/**
 * One artifact a column expects before a task can transition into it.
 * `key` is the slot name agents fill in (e.g. "draft_url", "test_results"),
 * `type` hints how the validator should interpret the value (text, link,
 * file, json), `description` is the natural-language requirement, and
 * `required` controls whether the validator may accept the task without it.
 */
export const ColumnDeliverable = Type.Object({
    key: Type.String({ minLength: 1, maxLength: 64 }),
    type: Type.Union([
        Type.Literal('text'),
        Type.Literal('link'),
        Type.Literal('file'),
        Type.Literal('json'),
        Type.Literal('boolean'),
    ]),
    description: Type.String({ minLength: 1, maxLength: 1024 }),
    required: Type.Boolean(),
})
export type ColumnDeliverable = Static<typeof ColumnDeliverable>

/**
 * Per-column mapping from this stage to an external system's status. The
 * external sync layer reads this to translate kanban transitions into
 * Jira workflow moves, GitHub PR state changes, etc. Each provider's
 * config shape is opaque (Type.Unknown) — the provider implementation
 * defines what it needs.
 */
export const ColumnExternalStatusMapping = Type.Object({
    provider: Type.String({ minLength: 1, maxLength: 32 }),
    externalStatusId: Type.String({ minLength: 1, maxLength: 128 }),
    externalStatusName: Type.Optional(Type.String({ maxLength: 256 })),
    config: Type.Optional(Type.Unknown()),
})
export type ColumnExternalStatusMapping = Static<typeof ColumnExternalStatusMapping>

// ── OrgProject ───────────────────────────────────────────────────────

export const OrgProject = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    positionId: Type.String(),
    goalId: Nullable(Type.String()),
    name: Type.String(),
    description: Nullable(Type.String()),
    status: Type.Enum(OrgProjectStatus),
    color: Nullable(Type.String()),
    kind: Type.Enum(OrgProjectKind),
})
export type OrgProject = Static<typeof OrgProject>

export const CreateOrgProjectRequest = Type.Object({
    positionId: ApId,
    goalId: Type.Optional(Nullable(ApId)),
    name: Type.String({ minLength: 1, maxLength: 256 }),
    description: Type.Optional(Nullable(Type.String({ maxLength: 4096 }))),
    color: Type.Optional(Nullable(Type.String({ maxLength: 7 }))),
    kind: Type.Optional(Type.Enum(OrgProjectKind)),
})
export type CreateOrgProjectRequest = Static<typeof CreateOrgProjectRequest>

export const UpdateOrgProjectRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 256 }),
    description: Nullable(Type.String({ maxLength: 4096 })),
    status: Type.Enum(OrgProjectStatus),
    goalId: Nullable(ApId),
    color: Nullable(Type.String({ maxLength: 7 })),
}))
export type UpdateOrgProjectRequest = Static<typeof UpdateOrgProjectRequest>

// ── Board Column ─────────────────────────────────────────────────────

export const OrgProjectColumn = Type.Object({
    ...BaseModelSchema,
    orgProjectId: Type.String(),
    name: Type.String(),
    color: Nullable(Type.String()),
    position: Type.Number(),
    /** Position whose persona owns this stage and validates incoming work. */
    ownerPositionId: Nullable(Type.String()),
    /** Free-text definition of done for this stage. */
    acceptanceCriteria: Nullable(Type.String()),
    /** Required and optional artifacts the agent must produce to advance. */
    expectedDeliverables: Type.Array(ColumnDeliverable),
    /** Mappings from this stage to external system statuses (Jira, Git, etc). */
    externalStatusMapping: Type.Array(ColumnExternalStatusMapping),
})
export type OrgProjectColumn = Static<typeof OrgProjectColumn>

export const CreateOrgProjectColumnRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 128 }),
    color: Type.Optional(Nullable(Type.String({ maxLength: 7 }))),
    position: Type.Optional(Type.Number()),
    ownerPositionId: Type.Optional(Nullable(ApId)),
    acceptanceCriteria: Type.Optional(Nullable(Type.String({ maxLength: 4096 }))),
    expectedDeliverables: Type.Optional(Type.Array(ColumnDeliverable)),
    externalStatusMapping: Type.Optional(Type.Array(ColumnExternalStatusMapping)),
})
export type CreateOrgProjectColumnRequest = Static<typeof CreateOrgProjectColumnRequest>

export const UpdateOrgProjectColumnRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 128 }),
    color: Nullable(Type.String({ maxLength: 7 })),
    position: Type.Number(),
    ownerPositionId: Nullable(ApId),
    acceptanceCriteria: Nullable(Type.String({ maxLength: 4096 })),
    expectedDeliverables: Type.Array(ColumnDeliverable),
    externalStatusMapping: Type.Array(ColumnExternalStatusMapping),
}))
export type UpdateOrgProjectColumnRequest = Static<typeof UpdateOrgProjectColumnRequest>

// ── Board Task ───────────────────────────────────────────────────────

export const OrgProjectTask = Type.Object({
    ...BaseModelSchema,
    orgProjectId: Type.String(),
    columnId: Type.String(),
    assigneePositionId: Nullable(Type.String()),
    title: Type.String(),
    description: Nullable(Type.String()),
    priority: Type.Enum(OrgProjectTaskPriority),
    position: Type.Number(),
    labels: Type.Array(Type.String()),
    externalSource: Nullable(Type.String()),
    externalId: Nullable(Type.String()),
    externalUrl: Nullable(Type.String()),
    lastSyncedAt: Nullable(Type.String()),
    dueDate: Nullable(Type.String()),
    tokenUsageCents: Type.Number(),
    /**
     * Concrete artifacts the assignee has produced for this task. Keys
     * match `ColumnDeliverable.key` on the destination column. The
     * transition validator reads this to verify "done" before moving the
     * task forward.
     */
    deliverables: Type.Record(Type.String(), Type.Unknown()),
    /**
     * Reason the most recent transition attempt was rejected, populated by
     * the validator and shown back to the assignee. Cleared on the next
     * accepted transition.
     */
    rejectionReason: Nullable(Type.String()),
    /** Stamp of the last accepted transition (used for audit / SLA). */
    lastTransitionAt: Nullable(Type.String()),
})
export type OrgProjectTask = Static<typeof OrgProjectTask>

export const CreateOrgProjectTaskRequest = Type.Object({
    columnId: ApId,
    assigneePositionId: Type.Optional(Nullable(ApId)),
    title: Type.String({ minLength: 1, maxLength: 512 }),
    description: Type.Optional(Nullable(Type.String({ maxLength: 8192 }))),
    priority: Type.Optional(Type.Enum(OrgProjectTaskPriority)),
    labels: Type.Optional(Type.Array(Type.String())),
    dueDate: Type.Optional(Nullable(Type.String())),
    deliverables: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type CreateOrgProjectTaskRequest = Static<typeof CreateOrgProjectTaskRequest>

export const UpdateOrgProjectTaskRequest = Type.Partial(Type.Object({
    columnId: ApId,
    assigneePositionId: Nullable(ApId),
    title: Type.String({ minLength: 1, maxLength: 512 }),
    description: Nullable(Type.String({ maxLength: 8192 })),
    priority: Type.Enum(OrgProjectTaskPriority),
    position: Type.Number(),
    labels: Type.Array(Type.String()),
    dueDate: Nullable(Type.String()),
    deliverables: Type.Record(Type.String(), Type.Unknown()),
}))
export type UpdateOrgProjectTaskRequest = Static<typeof UpdateOrgProjectTaskRequest>

/**
 * Request to move a task from its current column into a target column.
 * Goes through the stage-gated validator instead of a raw column update.
 * `deliverables` lets the caller submit (or top up) artifacts in the same
 * call so the agent doesn't have to PATCH twice. `force=true` skips
 * validation — reserved for human overrides; agents should never set it.
 */
export const MoveOrgProjectTaskRequest = Type.Object({
    targetColumnId: ApId,
    deliverables: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    note: Type.Optional(Type.String({ maxLength: 2048 })),
    force: Type.Optional(Type.Boolean()),
})
export type MoveOrgProjectTaskRequest = Static<typeof MoveOrgProjectTaskRequest>

export const MoveOrgProjectTaskResponse = Type.Object({
    decision: Type.Enum(TransitionDecision),
    task: OrgProjectTask,
    reason: Nullable(Type.String()),
    missingDeliverables: Type.Array(Type.String()),
})
export type MoveOrgProjectTaskResponse = Static<typeof MoveOrgProjectTaskResponse>

// ── Integration (Jira, GitHub Issues, Azure DevOps, etc.) ────────────

export const OrgProjectIntegration = Type.Object({
    ...BaseModelSchema,
    orgProjectId: Type.String(),
    provider: Type.Enum(IntegrationProvider),
    name: Type.String(),
    config: Type.Unknown(),
    syncDirection: Type.Enum(OrgSyncDirection),
    enabled: Type.Boolean(),
    lastSyncedAt: Nullable(Type.String()),
    connectionId: Nullable(Type.String()),
})
export type OrgProjectIntegration = Static<typeof OrgProjectIntegration>

export const CreateOrgProjectIntegrationRequest = Type.Object({
    provider: Type.Enum(IntegrationProvider),
    name: Type.String({ minLength: 1, maxLength: 256 }),
    config: Type.Unknown(),
    syncDirection: Type.Optional(Type.Enum(OrgSyncDirection)),
    connectionId: Type.Optional(Nullable(ApId)),
})
export type CreateOrgProjectIntegrationRequest = Static<typeof CreateOrgProjectIntegrationRequest>

// ── Repository (GitHub, GitLab, Bitbucket, etc.) ─────────────────────

export const OrgProjectRepository = Type.Object({
    ...BaseModelSchema,
    orgProjectId: Type.String(),
    provider: Type.Enum(RepositoryProvider),
    name: Type.String(),
    repoUrl: Type.String(),
    defaultBranch: Type.String(),
    connectionId: Nullable(Type.String()),
})
export type OrgProjectRepository = Static<typeof OrgProjectRepository>

export const CreateOrgProjectRepositoryRequest = Type.Object({
    provider: Type.Enum(RepositoryProvider),
    name: Type.String({ minLength: 1, maxLength: 256 }),
    repoUrl: Type.String({ minLength: 1 }),
    defaultBranch: Type.Optional(Type.String()),
    connectionId: Type.Optional(Nullable(ApId)),
})
export type CreateOrgProjectRepositoryRequest = Static<typeof CreateOrgProjectRepositoryRequest>

// ── Populated project for API responses ──────────────────────────────

export const PopulatedOrgProject = Type.Intersect([
    OrgProject,
    Type.Object({
        columns: Type.Array(OrgProjectColumn),
        taskCount: Type.Number(),
        integrations: Type.Array(OrgProjectIntegration),
        repositories: Type.Array(OrgProjectRepository),
    }),
])
export type PopulatedOrgProject = Static<typeof PopulatedOrgProject>
