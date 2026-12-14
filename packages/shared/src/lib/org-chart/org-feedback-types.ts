import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

// ── Goal Proposals (bottom-up) ─────────────────────────────────────────
//
// Agents propose goals that flow up the reporting chain to the nearest
// human for approval. A proposal is NOT a goal — it's a request to create
// one. Only after human approval does it become an active Goal that gets
// decomposed and worked on. This is the governance gate that keeps the
// org from running away on self-generated priorities.

export enum GoalProposalStatus {
    PENDING = 'pending',
    APPROVED = 'approved',
    MODIFIED = 'modified',
    REJECTED = 'rejected',
}

export enum GoalProposalPriority {
    LOW = 'low',
    MEDIUM = 'medium',
    HIGH = 'high',
    CRITICAL = 'critical',
}

export const GoalProposal = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    /** Position that proposed this goal. */
    proposedByPositionId: Type.String(),
    /** Position that should own the goal if approved. Usually the proposer, but can be a different team. */
    targetPositionId: Type.String(),
    /** Human that reviewed the proposal (null while pending). */
    reviewedByUserId: Nullable(Type.String()),
    title: Type.String(),
    description: Nullable(Type.String()),
    /** Why this goal matters — the agent's reasoning for proposing it. */
    justification: Type.String(),
    priority: Type.Enum(GoalProposalPriority),
    status: Type.Enum(GoalProposalStatus),
    /** Human's comment when approving/modifying/rejecting. */
    reviewComment: Nullable(Type.String()),
    /** If approved, the Goal ID that was created from this proposal. */
    createdGoalId: Nullable(Type.String()),
    reviewedAt: Nullable(Type.String()),
})
export type GoalProposal = Static<typeof GoalProposal>

export const CreateGoalProposalRequest = Type.Object({
    proposedByPositionId: ApId,
    targetPositionId: Type.Optional(ApId),
    title: Type.String({ minLength: 1, maxLength: 512 }),
    description: Type.Optional(Type.String({ maxLength: 4096 })),
    justification: Type.String({ minLength: 1, maxLength: 4096 }),
    priority: Type.Optional(Type.Enum(GoalProposalPriority)),
})
export type CreateGoalProposalRequest = Static<typeof CreateGoalProposalRequest>

export const ReviewGoalProposalRequest = Type.Object({
    status: Type.Union([
        Type.Literal(GoalProposalStatus.APPROVED),
        Type.Literal(GoalProposalStatus.MODIFIED),
        Type.Literal(GoalProposalStatus.REJECTED),
    ]),
    comment: Type.Optional(Type.String({ maxLength: 4096 })),
    /** When modifying, the human can change the title/description/priority. */
    modifiedTitle: Type.Optional(Type.String({ minLength: 1, maxLength: 512 })),
    modifiedDescription: Type.Optional(Type.String({ maxLength: 4096 })),
    modifiedPriority: Type.Optional(Type.Enum(GoalProposalPriority)),
})
export type ReviewGoalProposalRequest = Static<typeof ReviewGoalProposalRequest>


// ── Status Reports (periodic) ──────────────────────────────────────────
//
// Each position generates a periodic report summarizing work since the
// last report. Managers aggregate their reports' reports. These bubble up
// the chain and land in the executive dashboard so humans have a clear
// read on org health without asking.

export enum StatusReportPeriod {
    DAILY = 'daily',
    WEEKLY = 'weekly',
    MONTHLY = 'monthly',
}

export const StatusReport = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    positionId: Type.String(),
    period: Type.Enum(StatusReportPeriod),
    /** ISO timestamp: start of the reporting window. */
    periodStart: Type.String(),
    /** ISO timestamp: end of the reporting window. */
    periodEnd: Type.String(),
    /** LLM-generated markdown summary. */
    summary: Type.String(),
    /** Structured data: tasks completed, in-progress, blocked. */
    metrics: Type.Object({
        tasksCompleted: Type.Number(),
        tasksInProgress: Type.Number(),
        tasksBlocked: Type.Number(),
        goalsOnTrack: Type.Number(),
        goalsAtRisk: Type.Number(),
        goalsBehind: Type.Number(),
        tokenUsage: Type.Number(),
        estimatedCostCents: Type.Number(),
    }),
    /** For manager positions: aggregated data from direct reports. */
    directReportSummaries: Nullable(Type.Array(Type.Object({
        positionId: Type.String(),
        positionTitle: Type.String(),
        highlight: Type.String(),
        status: Type.Union([
            Type.Literal('on_track'),
            Type.Literal('at_risk'),
            Type.Literal('behind'),
        ]),
    }))),
})
export type StatusReport = Static<typeof StatusReport>

export const GenerateStatusReportRequest = Type.Object({
    positionId: ApId,
    period: Type.Optional(Type.Enum(StatusReportPeriod)),
})
export type GenerateStatusReportRequest = Static<typeof GenerateStatusReportRequest>


// ── Performance Feedback ───────────────────────────────────────────────
//
// Three channels of feedback, weighted by source:
//   human > peer > self
// Human feedback is ground truth; peer feedback comes from column-owner
// rejections, cross-team reviews, and explicit ratings; self-assessment
// is the agent's own view.

export enum FeedbackSource {
    HUMAN = 'human',
    PEER = 'peer',
    SELF = 'self',
}

export enum FeedbackCategory {
    QUALITY = 'quality',
    SPEED = 'speed',
    COMMUNICATION = 'communication',
    INITIATIVE = 'initiative',
    RELIABILITY = 'reliability',
    GENERAL = 'general',
}

/** Weight multipliers — human feedback counts 3x, peer 2x, self 1x. */
export const FEEDBACK_WEIGHTS: Record<FeedbackSource, number> = {
    [FeedbackSource.HUMAN]: 3,
    [FeedbackSource.PEER]: 2,
    [FeedbackSource.SELF]: 1,
}

export const PositionFeedback = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    /** Position receiving the feedback. */
    positionId: Type.String(),
    /** Who gave the feedback — human userId, peer positionId, or self positionId. */
    sourceId: Type.String(),
    sourceType: Type.Enum(FeedbackSource),
    category: Type.Enum(FeedbackCategory),
    /** 1-5 rating. */
    rating: Type.Number({ minimum: 1, maximum: 5 }),
    comment: Nullable(Type.String()),
    /** Optional reference to the task/goal that prompted this feedback. */
    referenceId: Nullable(Type.String()),
    referenceType: Nullable(Type.Union([
        Type.Literal('task'),
        Type.Literal('goal'),
        Type.Literal('status_report'),
    ])),
})
export type PositionFeedback = Static<typeof PositionFeedback>

export const CreatePositionFeedbackRequest = Type.Object({
    positionId: ApId,
    sourceType: Type.Enum(FeedbackSource),
    category: Type.Optional(Type.Enum(FeedbackCategory)),
    rating: Type.Number({ minimum: 1, maximum: 5 }),
    comment: Type.Optional(Type.String({ maxLength: 4096 })),
    referenceId: Type.Optional(ApId),
    referenceType: Type.Optional(Type.Union([
        Type.Literal('task'),
        Type.Literal('goal'),
        Type.Literal('status_report'),
    ])),
})
export type CreatePositionFeedbackRequest = Static<typeof CreatePositionFeedbackRequest>

/** Computed performance score for a position — weighted average of all feedback. */
export const PerformanceScore = Type.Object({
    positionId: Type.String(),
    overallScore: Type.Number({ minimum: 0, maximum: 5 }),
    totalFeedbackCount: Type.Number(),
    humanFeedbackCount: Type.Number(),
    peerFeedbackCount: Type.Number(),
    selfFeedbackCount: Type.Number(),
    byCategory: Type.Record(Type.String(), Type.Number()),
})
export type PerformanceScore = Static<typeof PerformanceScore>
