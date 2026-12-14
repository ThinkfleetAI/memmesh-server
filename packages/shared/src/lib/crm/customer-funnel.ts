import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { CustomerLifecycleStage } from './customer'

/**
 * Customer funnel — Phase 2 of the CRM kanban.
 *
 * Phase 1 hardcoded a 5-column kanban (lead → prospect → active → lapsed
 * → churned) tied to `Customer.lifecycleStage`. Phase 2 lets each project
 * define its own stages with custom labels + colors + ordering, while
 * keeping the underlying `lifecycleStage` enum as the coarse hint for
 * Activepieces triggers, lapsed-customer detection, and the customer
 * webhook system.
 *
 * Layering: each funnel stage maps to one of the 5 lifecycle enum values.
 * Operators get ergonomic labels ("Hot Lead" / "Warm Lead" both → 'lead'),
 * the rest of the platform sees the same coarse enum values it already
 * knows. No breaking changes to existing customer queries or pieces.
 *
 * Customer routing: each customer carries a nullable `funnelStageKey`.
 * Drag-and-drop on the kanban updates both `funnelStageKey` (for display)
 * and `lifecycleStage` (from the stage's `lifecycleStage` field) atomically.
 * Customers without a funnelStageKey fall back to grouping by
 * lifecycleStage, so existing customers from Phase 1 just work.
 */

export const CustomerFunnelStage = Type.Object({
    /** Stable identifier within the funnel (slug-style: 'cold-lead', 'qualified'). */
    key: Type.String({ minLength: 1, maxLength: 64, pattern: '^[a-zA-Z0-9_-]+$' }),
    /** Operator-facing label shown on the kanban column header. */
    label: Type.String({ minLength: 1, maxLength: 64 }),
    /** Optional one-line description shown under the label. */
    description: Nullable(Type.String({ maxLength: 200 })),
    /** Tailwind-friendly accent color name (e.g., 'sky', 'violet', 'emerald'). */
    color: Type.String({ minLength: 1, maxLength: 32 }),
    /** Sort order within the funnel — lower is left. */
    sortOrder: Type.Number({ minimum: 0 }),
    /** Maps to one of the 5 underlying lifecycle enum values. Multiple
     *  funnel stages can share the same lifecycleStage (e.g., 'cold-lead'
     *  + 'warm-lead' both → 'lead'). Keeps Activepieces triggers + lapsed
     *  detection working without per-funnel awareness. */
    lifecycleStage: Type.Enum(CustomerLifecycleStage),
})
export type CustomerFunnelStage = Static<typeof CustomerFunnelStage>

export const CustomerFunnel = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String({ minLength: 1, maxLength: 128 }),
    description: Nullable(Type.String({ maxLength: 500 })),
    /** Exactly one funnel per project is the default. v1 ships single-funnel
     *  per project; multi-funnel-per-project is a Phase 3 follow-up. */
    isDefault: Type.Boolean(),
    stages: Type.Array(CustomerFunnelStage),
})
export type CustomerFunnel = Static<typeof CustomerFunnel>

export const CreateCustomerFunnelRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 128 }),
    description: Type.Optional(Type.String({ maxLength: 500 })),
    isDefault: Type.Optional(Type.Boolean()),
    stages: Type.Array(CustomerFunnelStage, { minItems: 1, maxItems: 20 }),
})
export type CreateCustomerFunnelRequest = Static<typeof CreateCustomerFunnelRequest>

export const UpdateCustomerFunnelRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    description: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    isDefault: Type.Optional(Type.Boolean()),
    stages: Type.Optional(Type.Array(CustomerFunnelStage, { minItems: 1, maxItems: 20 })),
})
export type UpdateCustomerFunnelRequest = Static<typeof UpdateCustomerFunnelRequest>

/**
 * Default funnel template seeded for projects that don't have one.
 * Mirrors the Phase 1 hardcoded columns 1:1 so existing customers map
 * cleanly without operator action.
 */
export const DEFAULT_FUNNEL_STAGES: CustomerFunnelStage[] = [
    {
        key: 'lead',
        label: 'Lead',
        description: 'New, not yet contacted.',
        color: 'sky',
        sortOrder: 0,
        lifecycleStage: CustomerLifecycleStage.LEAD,
    },
    {
        key: 'prospect',
        label: 'Prospect',
        description: 'Engaged — replied, called back, scheduled.',
        color: 'violet',
        sortOrder: 1,
        lifecycleStage: CustomerLifecycleStage.PROSPECT,
    },
    {
        key: 'active',
        label: 'Active',
        description: 'Active customer — has booked or purchased.',
        color: 'emerald',
        sortOrder: 2,
        lifecycleStage: CustomerLifecycleStage.ACTIVE,
    },
    {
        key: 'lapsed',
        label: 'Lapsed',
        description: 'No interaction in 60+ days.',
        color: 'amber',
        sortOrder: 3,
        lifecycleStage: CustomerLifecycleStage.LAPSED,
    },
    {
        key: 'churned',
        label: 'Churned',
        description: 'Lost — opted out or unresponsive.',
        color: 'rose',
        sortOrder: 4,
        lifecycleStage: CustomerLifecycleStage.CHURNED,
    },
]
