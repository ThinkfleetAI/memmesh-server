import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'

export enum SystemAction {
    CONNECTION_REFRESH = 'CONNECTION_REFRESH',
    DASHBOARD_PREFETCH = 'DASHBOARD_PREFETCH',
}

export const ScheduledTask = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    chatbotId: Nullable(Type.String()),
    personaId: Nullable(Type.String()),
    name: Type.String(),
    description: Nullable(Type.String()),
    taskPrompt: Type.String(),
    cronExpression: Type.String(),
    timezone: Nullable(Type.String()),
    enabled: Type.Boolean(),
    lastRunAt: Nullable(Type.String()),
    nextRunAt: Nullable(Type.String()),
    createdById: Nullable(Type.String()),
    isSystem: Type.Boolean(),
    systemAction: Nullable(Type.String()),
})
export type ScheduledTask = Static<typeof ScheduledTask>

export const CreateScheduledTaskRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    description: Type.Optional(Nullable(Type.String())),
    taskPrompt: Type.String({ minLength: 1, maxLength: 10000 }),
    cronExpression: Type.String({ minLength: 9, maxLength: 100 }),
    timezone: Type.Optional(Type.String()),
    personaId: Type.Optional(Type.String()),
    enabled: Type.Optional(Type.Boolean()),
})
export type CreateScheduledTaskRequest = Static<typeof CreateScheduledTaskRequest>

export const UpdateScheduledTaskRequest = Type.Object({
    name: Type.Optional(Type.String()),
    description: Type.Optional(Nullable(Type.String())),
    taskPrompt: Type.Optional(Type.String()),
    cronExpression: Type.Optional(Type.String()),
    timezone: Type.Optional(Type.String()),
    personaId: Type.Optional(Type.String()),
    enabled: Type.Optional(Type.Boolean()),
})
export type UpdateScheduledTaskRequest = Static<typeof UpdateScheduledTaskRequest>
