import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { AutonomyLevel, GoalLevel, GoalStatus, OrgPositionStatus, PositionAssigneeType } from './org-chart-types'

export { OrgPositionStatus, GoalLevel, GoalStatus, PositionAssigneeType, AutonomyLevel, capAutonomyLevel, exceedsAutonomy } from './org-chart-types'
export {
    GoalProposalStatus, GoalProposalPriority,
    GoalProposal, CreateGoalProposalRequest, ReviewGoalProposalRequest,
    StatusReportPeriod, StatusReport, GenerateStatusReportRequest,
    FeedbackSource, FeedbackCategory, FEEDBACK_WEIGHTS,
    PositionFeedback, CreatePositionFeedbackRequest, PerformanceScore,
} from './org-feedback-types'

// ── OrgPosition ──────────────────────────────────────────────────────

export const OrgPosition = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    title: Type.String(),
    role: Type.String(),
    department: Nullable(Type.String()),
    color: Nullable(Type.String()),
    status: Type.Enum(OrgPositionStatus),
    assigneeType: Type.Enum(PositionAssigneeType),
    userId: Nullable(Type.String()),
    reportsToId: Nullable(Type.String()),
    personaId: Nullable(Type.String()),
    capabilities: Nullable(Type.String()),
    systemPrompt: Nullable(Type.String()),
    rules: Nullable(Type.String()),
    expectedOutcomes: Nullable(Type.String()),
    toolIds: Type.Array(Type.String()),
    runtimeConfig: Nullable(Type.Unknown()),
    budgetMonthlyCents: Type.Number(),
    spentMonthlyCents: Type.Number(),
    heartbeatIntervalSec: Nullable(Type.Number()),
    positionX: Type.Number(),
    positionY: Type.Number(),
    autonomyLevel: Type.Union([Type.Enum(AutonomyLevel), Type.Null()]),
    lastDecomposedAt: Nullable(Type.String()),
    lastPlannedAt: Nullable(Type.String()),
})
export type OrgPosition = Static<typeof OrgPosition>

export const CreateOrgPositionRequest = Type.Object({
    title: Type.String({ minLength: 1, maxLength: 256 }),
    role: Type.String({ minLength: 1, maxLength: 128 }),
    department: Type.Optional(Nullable(Type.String({ maxLength: 256 }))),
    color: Type.Optional(Nullable(Type.String({ maxLength: 7 }))),
    assigneeType: Type.Optional(Type.Enum(PositionAssigneeType)),
    userId: Type.Optional(Nullable(ApId)),
    reportsToId: Type.Optional(Nullable(ApId)),
    personaId: Type.Optional(Nullable(ApId)),
    capabilities: Type.Optional(Nullable(Type.String({ maxLength: 2048 }))),
    systemPrompt: Type.Optional(Nullable(Type.String({ maxLength: 8192 }))),
    rules: Type.Optional(Nullable(Type.String({ maxLength: 4096 }))),
    expectedOutcomes: Type.Optional(Nullable(Type.String({ maxLength: 4096 }))),
    toolIds: Type.Optional(Type.Array(Type.String())),
    runtimeConfig: Type.Optional(Type.Any()),
    budgetMonthlyCents: Type.Optional(Type.Number({ minimum: 0 })),
    heartbeatIntervalSec: Type.Optional(Nullable(Type.Number({ minimum: 30 }))),
    positionX: Type.Optional(Type.Number()),
    positionY: Type.Optional(Type.Number()),
    autonomyLevel: Type.Optional(Type.Union([Type.Enum(AutonomyLevel), Type.Null()])),
})
export type CreateOrgPositionRequest = Static<typeof CreateOrgPositionRequest>

export const UpdateOrgPositionRequest = Type.Partial(Type.Object({
    title: Type.String({ minLength: 1, maxLength: 256 }),
    role: Type.String({ minLength: 1, maxLength: 128 }),
    department: Nullable(Type.String({ maxLength: 256 })),
    color: Nullable(Type.String({ maxLength: 7 })),
    assigneeType: Type.Enum(PositionAssigneeType),
    userId: Nullable(ApId),
    status: Type.Enum(OrgPositionStatus),
    reportsToId: Nullable(ApId),
    personaId: Nullable(ApId),
    capabilities: Nullable(Type.String({ maxLength: 2048 })),
    systemPrompt: Nullable(Type.String({ maxLength: 8192 })),
    rules: Nullable(Type.String({ maxLength: 4096 })),
    expectedOutcomes: Nullable(Type.String({ maxLength: 4096 })),
    toolIds: Type.Array(Type.String()),
    runtimeConfig: Type.Any(),
    budgetMonthlyCents: Type.Number({ minimum: 0 }),
    heartbeatIntervalSec: Nullable(Type.Number({ minimum: 30 })),
    positionX: Type.Number(),
    positionY: Type.Number(),
    autonomyLevel: Type.Union([Type.Enum(AutonomyLevel), Type.Null()]),
}))
export type UpdateOrgPositionRequest = Static<typeof UpdateOrgPositionRequest>

// ── Goal ─────────────────────────────────────────────────────────────

export const KeyResult = Type.Object({
    metric: Type.String({ description: 'What to measure (e.g., "Monthly recurring revenue")' }),
    target: Type.String({ description: 'Target value (e.g., "$30,000")' }),
    current: Type.Optional(Type.String({ description: 'Current value (e.g., "$12,000")' })),
    unit: Type.Optional(Type.String({ description: 'Unit of measurement (e.g., "$", "%", "users")' })),
})
export type KeyResult = Static<typeof KeyResult>

export const Goal = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    title: Type.String(),
    description: Nullable(Type.String()),
    level: Type.Enum(GoalLevel),
    status: Type.Enum(GoalStatus),
    parentId: Nullable(Type.String()),
    ownerPositionId: Nullable(Type.String()),
    targetDate: Nullable(Type.String()),
    successCriteria: Nullable(Type.String({ description: 'What does "done" look like? Clear, measurable definition of success.' })),
    keyResults: Type.Optional(Type.Array(KeyResult, { description: 'Quantifiable key results that indicate progress toward the goal.' })),
    progressPercent: Type.Optional(Type.Number({ minimum: 0, maximum: 100, description: 'Overall progress 0-100%' })),
    lastEvaluatedAt: Nullable(Type.String({ description: 'When the agent last checked progress on this goal' })),
    lastAgentNote: Nullable(Type.String({ description: 'Agent note from last evaluation (what was done, blockers, next steps)' })),
})
export type Goal = Static<typeof Goal>

export const CreateGoalRequest = Type.Object({
    title: Type.String({ minLength: 1, maxLength: 512 }),
    description: Type.Optional(Nullable(Type.String({ maxLength: 4096 }))),
    level: Type.Enum(GoalLevel),
    parentId: Type.Optional(Nullable(ApId)),
    ownerPositionId: Type.Optional(Nullable(ApId)),
    targetDate: Type.Optional(Nullable(Type.String())),
    successCriteria: Type.Optional(Nullable(Type.String({ maxLength: 4096 }))),
    keyResults: Type.Optional(Type.Array(KeyResult)),
})
export type CreateGoalRequest = Static<typeof CreateGoalRequest>

export const UpdateGoalRequest = Type.Partial(Type.Object({
    title: Type.String({ minLength: 1, maxLength: 512 }),
    description: Nullable(Type.String({ maxLength: 4096 })),
    level: Type.Enum(GoalLevel),
    status: Type.Enum(GoalStatus),
    parentId: Nullable(ApId),
    ownerPositionId: Nullable(ApId),
    targetDate: Nullable(Type.String()),
    successCriteria: Nullable(Type.String({ maxLength: 4096 })),
    keyResults: Type.Array(KeyResult),
    progressPercent: Type.Number({ minimum: 0, maximum: 100 }),
    lastEvaluatedAt: Nullable(Type.String()),
    lastAgentNote: Nullable(Type.String({ maxLength: 4096 })),
}))
export type UpdateGoalRequest = Static<typeof UpdateGoalRequest>

// ── Populated types for API responses ────────────────────────────────

export const PopulatedOrgPosition = Type.Intersect([
    OrgPosition,
    Type.Object({
        reportsTo: Nullable(OrgPosition),
        directReports: Type.Array(OrgPosition),
        goals: Type.Array(Goal),
    }),
])
export type PopulatedOrgPosition = Static<typeof PopulatedOrgPosition>

// ── OrgSettings (one row per project) ───────────────────────────────

export const OrgSettings = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    autonomyLevel: Type.Enum(AutonomyLevel),
    heartbeatEnabled: Type.Boolean(),
    heartbeatIntervalSec: Type.Number(),
    systemContext: Nullable(Type.String()),
    // Org-wide monthly budget. The HARD cap on total LLM spend across ALL
    // agents in the project. 0 = unlimited (matches per-position semantics).
    // The runaway 2026-04 cost $thousands because per-position budgets
    // compound: each spawned position got its own slice of the parent's
    // budget, with no master cap. This field replaces that model.
    monthlyBudgetCents: Type.Number(),
    monthlySpentCents: Type.Number(),
    lastBudgetResetAt: Nullable(Type.String()),
    // Per-project overrides for org chart safety limits. When non-null,
    // these take precedence over the platform plan defaults. Each project
    // can dial its limits down (or up to the platform-admin ceiling, see
    // org-chart-limits.ts for the clamping logic). Null = inherit from
    // the platform plan.
    orgChartMaxDepthOverride: Nullable(Type.Number()),
    orgChartMaxPositionsOverride: Nullable(Type.Number()),
    orgChartMaxDirectReportsOverride: Nullable(Type.Number()),
    orgChartMaxLayerWidthOverride: Nullable(Type.Number()),
})
export type OrgSettings = Static<typeof OrgSettings>

export const UpdateOrgSettingsRequest = Type.Partial(Type.Object({
    autonomyLevel: Type.Enum(AutonomyLevel),
    heartbeatEnabled: Type.Boolean(),
    heartbeatIntervalSec: Type.Number({ minimum: 30 }),
    systemContext: Nullable(Type.String({ maxLength: 8192 })),
    // Only the budget cap is user-mutable. monthlySpentCents and
    // lastBudgetResetAt are server-managed via cost-tracking-service.
    monthlyBudgetCents: Type.Number({ minimum: 0 }),
    // Project-level overrides for org chart safety limits. Pass null to
    // clear the override and inherit from the platform plan. Pass a
    // positive number to override. Server-side clamps to the platform
    // ceiling so a project can't exceed admin-imposed maximums.
    orgChartMaxDepthOverride: Nullable(Type.Number({ minimum: 1, maximum: 20 })),
    orgChartMaxPositionsOverride: Nullable(Type.Number({ minimum: 1, maximum: 10000 })),
    orgChartMaxDirectReportsOverride: Nullable(Type.Number({ minimum: 1, maximum: 100 })),
    orgChartMaxLayerWidthOverride: Nullable(Type.Number({ minimum: 1, maximum: 1000 })),
}))
export type UpdateOrgSettingsRequest = Static<typeof UpdateOrgSettingsRequest>

// ── OrgActivityLog ──────────────────────────────────────────────────

export const OrgActivityLog = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    positionId: Nullable(Type.String()),
    goalId: Nullable(Type.String()),
    eventType: Type.String(),
    summary: Type.String(),
    detail: Nullable(Type.Unknown()),
    positionTitle: Nullable(Type.String()),
    sessionId: Nullable(Type.String()),
    status: Type.String(),
})
export type OrgActivityLog = Static<typeof OrgActivityLog>
