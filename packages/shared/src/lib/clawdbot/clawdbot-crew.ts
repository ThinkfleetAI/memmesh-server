import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

export enum CrewStatus {
    ACTIVE = 'active',
    PAUSED = 'paused',
    DISBANDED = 'disbanded',
}

export enum CrewExecutionStatus {
    PENDING = 'pending',
    DECOMPOSING = 'decomposing',
    ASSIGNING = 'assigning',
    RUNNING = 'running',
    BLOCKED = 'blocked',
    COMPLETING = 'completing',
    SUCCEEDED = 'succeeded',
    FAILED = 'failed',
    CANCELED = 'canceled',
}

export const ClawdbotCrew = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    orgPositionId: Nullable(Type.String()),
    name: Type.String(),
    description: Nullable(Type.String()),
    leadChatbotId: Nullable(Type.String()),
    status: Type.Enum(CrewStatus),
    createdBy: Type.String(),
})
export type ClawdbotCrew = Static<typeof ClawdbotCrew>

export const ClawdbotCrewMember = Type.Object({
    ...BaseModelSchema,
    crewId: ApId,
    chatbotId: ApId,
    role: Type.String(),
})
export type ClawdbotCrewMember = Static<typeof ClawdbotCrewMember>

export const ClawdbotCrewExecution = Type.Object({
    ...BaseModelSchema,
    crewId: ApId,
    projectId: ApId,
    userId: Type.String(),
    objective: Type.String(),
    status: Type.Enum(CrewExecutionStatus),
    decomposition: Nullable(Type.Unknown()),
    totalTasks: Type.Number(),
    completedTasks: Type.Number(),
    failedTasks: Type.Number(),
    blockedTasks: Type.Number(),
    startedAt: Nullable(Type.String()),
    completedAt: Nullable(Type.String()),
    summary: Nullable(Type.String()),
    artifacts: Nullable(Type.Unknown()),
    errorMessage: Nullable(Type.String()),
    constraints: Nullable(Type.Unknown()),
    rootTaskId: Nullable(Type.String()),
})
export type ClawdbotCrewExecution = Static<typeof ClawdbotCrewExecution>

export const CreateCrewRequest = Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Type.Optional(Type.String()),
    leadPersonaId: Type.String({ minLength: 1 }),
    members: Type.Optional(Type.Array(Type.Object({
        personaId: Type.String({ minLength: 1 }),
        role: Type.String({ minLength: 1 }),
    }))),
})
export type CreateCrewRequest = Static<typeof CreateCrewRequest>

export const UpdateCrewRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1 }),
    description: Nullable(Type.String()),
    leadChatbotId: ApId,
    status: Type.Enum(CrewStatus),
}))
export type UpdateCrewRequest = Static<typeof UpdateCrewRequest>

export const ExecuteCrewRequest = Type.Object({
    objective: Type.String({ minLength: 1 }),
    constraints: Type.Optional(Type.Object({
        maxConcurrentTasks: Type.Optional(Type.Number({ minimum: 1 })),
        timeBudgetSec: Type.Optional(Type.Number({ minimum: 1 })),
    })),
})
export type ExecuteCrewRequest = Static<typeof ExecuteCrewRequest>
