import { Static, Type } from '@sinclair/typebox'

/**
 * Template variables — operator-defined `{{var}}` substitutions that
 * apply to the agent's system prompt at call time. Retell calls these
 * "Variables" and exposes them via a `{}` panel next to the prompt.
 *
 * Scope today:
 *   - Custom static values (key + default + description) maintained on
 *     the Chatbot row.
 *   - Built-ins (current_time, current_date, day_of_week, agent_name)
 *     are NOT stored here — they're resolved at runtime by the prompt
 *     interpolator. Storing them would let operators "edit" things
 *     they shouldn't (e.g. shadowing the real current_time).
 *
 * The `name` is the token used inside `{{...}}` — alphanumeric +
 * underscore, snake_case by convention. Validated client- and
 * server-side. Description is optional, surfaced in the picker UI.
 */
export const TemplateVariable = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 64, pattern: '^[a-z][a-z0-9_]*$' }),
    description: Type.Optional(Type.String({ maxLength: 256 })),
    defaultValue: Type.String({ maxLength: 1024 }),
})
export type TemplateVariable = Static<typeof TemplateVariable>

/**
 * Reserved tokens that the runtime resolves on its own. Operators may
 * not override these via custom variables — the editor blocks names
 * that collide with this set.
 */
export const RESERVED_TEMPLATE_VARIABLE_NAMES = [
    'current_time',
    'current_date',
    'current_datetime',
    'day_of_week',
    'agent_name',
] as const
