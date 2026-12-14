import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * The single objective the agent is trying to accomplish on a call.
 * SalesGPT keeps one goal per agent ("schedule a service call",
 * "qualify the lead and book a demo"); we follow that shape.
 *
 * `entitiesRequired` lists the keys we must collect before the goal
 * counts as complete (e.g. callerName, appointmentDate, vehicleVin).
 * `successCriteria` is a free-form jsonb so operators can encode
 * branching conditions later (e.g. { allOf: [...], anyOf: [...] }).
 */

/**
 * Field types shown to the operator. Mirrors Retell's post-call data
 * extraction kinds so operators landing here from Retell aren't
 * relearning a model.
 *  - text     : free-form short string
 *  - selector : pick-one from `choices`
 *  - boolean  : yes / no (UI label "Yes/No")
 *  - number   : numeric value
 *
 * Optional on read for back-compat; treat absent as 'text'.
 */
export const RequiredEntityKind = Type.Union([
    Type.Literal('text'),
    Type.Literal('selector'),
    Type.Literal('boolean'),
    Type.Literal('number'),
])
export type RequiredEntityKind = Static<typeof RequiredEntityKind>

export const RequiredEntity = Type.Object({
    key: Type.String({ minLength: 1, maxLength: 64 }),
    label: Type.String({ maxLength: 128 }),
    description: Nullable(Type.String({ maxLength: 512 })),
    required: Type.Boolean(),
    /** Field type. Optional on read for back-compat; UI treats absent as 'text'. */
    kind: Type.Optional(RequiredEntityKind),
    /** Selector only — the pick-one choices. */
    choices: Type.Optional(Type.Array(Type.String({ maxLength: 128 }))),
    /** Text only — example values that guide the model's output format
     *  (e.g. "+1 (555) 123-4567" for a phone number field). */
    formatExamples: Type.Optional(Type.Array(Type.String({ maxLength: 256 }))),
    /** Retell-style "Optional" toggle. When true, the field is only
     *  populated if `populateCondition` matches at end-of-call. */
    populateOnlyWhen: Type.Optional(Type.Boolean()),
    populateCondition: Type.Optional(Nullable(Type.String({ maxLength: 512 }))),
})
export type RequiredEntity = Static<typeof RequiredEntity>

export const AgentGoal = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    chatbotId: ApId,
    description: Type.String({ minLength: 1 }),
    entitiesRequired: Type.Array(RequiredEntity),
    successCriteria: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type AgentGoal = Static<typeof AgentGoal>

export const UpsertAgentGoalRequest = Type.Object({
    description: Type.String({ minLength: 1 }),
    entitiesRequired: Type.Array(RequiredEntity),
    successCriteria: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type UpsertAgentGoalRequest = Static<typeof UpsertAgentGoalRequest>
