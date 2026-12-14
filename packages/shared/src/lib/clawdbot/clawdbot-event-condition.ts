import { Static, Type } from '@sinclair/typebox'

export enum EventConditionOperator {
    ABSENT_IN_LAST_DAYS = 'absent_in_last_days',
    AT_LEAST_N_IN_LAST_DAYS = 'at_least_n_in_last_days',
    AT_MOST_N_IN_LAST_DAYS = 'at_most_n_in_last_days',
    EVER_DONE = 'ever_done',
    NEVER_DONE = 'never_done',
}

export const EventCondition = Type.Object({
    operator: Type.Enum(EventConditionOperator),
    eventType: Type.String(),
    withinDays: Type.Optional(Type.Number({ minimum: 1, maximum: 3650 })),
    count: Type.Optional(Type.Number({ minimum: 0, maximum: 10000 })),
})
export type EventCondition = Static<typeof EventCondition>
