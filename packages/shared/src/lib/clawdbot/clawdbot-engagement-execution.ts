import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum EngagementExecutionStatus {
    RUNNING = 'running',
    COMPLETED = 'completed',
    FAILED = 'failed',
    PARTIAL = 'partial',
    CANCELLED = 'cancelled',
}

export const ClawdbotEngagementExecution = Type.Object({
    ...BaseModelSchema,
    engagementRuleId: ApId,
    projectId: ApId,
    status: Type.Enum(EngagementExecutionStatus),
    contactsTargeted: Type.Number(),
    contactsReached: Type.Number(),
    contactsConverted: Type.Number(),
    errorMessage: Nullable(Type.String()),
    startedAt: Type.String(),
    completedAt: Nullable(Type.String()),
    executionDetails: Nullable(Type.Unknown()),
})
export type ClawdbotEngagementExecution = Static<typeof ClawdbotEngagementExecution>
