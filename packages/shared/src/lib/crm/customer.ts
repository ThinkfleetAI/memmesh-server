import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum CustomerLifecycleStage {
    LEAD = 'lead',
    PROSPECT = 'prospect',
    ACTIVE = 'active',
    LAPSED = 'lapsed',
    CHURNED = 'churned',
}

export enum CustomerSource {
    MANUAL = 'manual',
    INBOUND_CALL = 'inbound_call',
    OUTBOUND_CALL = 'outbound_call',
    INBOUND_SMS = 'inbound_sms',
    OUTBOUND_SMS = 'outbound_sms',
    INBOUND_EMAIL = 'inbound_email',
    OUTBOUND_EMAIL = 'outbound_email',
    REVIEW = 'review',
    FORM = 'form',
    IMPORT = 'import',
    SYSTEM = 'system',
}

export const Customer = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    locationId: Nullable(ApId),
    displayName: Type.String(),
    firstName: Nullable(Type.String()),
    lastName: Nullable(Type.String()),
    email: Nullable(Type.String()),
    phone: Nullable(Type.String()),
    externalId: Nullable(Type.String()),
    /** Source-system-keyed external ids. Coexists with `externalId`
     *  (singular) — typically `{ shopify: '123', hubspot: 'abc' }`. */
    externalIds: Nullable(Type.Record(Type.String(), Type.String())),
    tags: Type.Array(Type.String()),
    lifecycleStage: Type.Enum(CustomerLifecycleStage),
    /** Funnel-specific stage key (e.g. 'cold-lead' / 'warm-lead'). Maps
     *  to one of the lifecycleStage enum values via the funnel's stage
     *  definition. Null = use lifecycleStage as the funnel column. */
    funnelStageKey: Nullable(Type.String()),
    source: Type.Enum(CustomerSource),
    firstSeenAt: Nullable(Type.String()),
    lastInteractionAt: Nullable(Type.String()),
    lastAppointmentAt: Nullable(Type.String()),
    followUpBy: Nullable(Type.String()),
    notes: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    // ── Fields merged from AgentContact during the unification ──
    /** Free-text relationship label, e.g. "primary" / "spouse". */
    relationship: Nullable(Type.String()),
    /** Emergency contact flag (paged before other rows in lookups). */
    isEmergency: Type.Boolean(),
    /** Sort hint — higher priority floats to the top of lookup lists. */
    priority: Type.Integer(),
    /** ISO date (YYYY-MM-DD). Drives the rewards birthday-worker. */
    birthday: Nullable(Type.String()),
    /** ISO date the operator considers this person to have become a
     *  customer (often pre-dates `firstSeenAt`, which is system-clock). */
    customerSince: Nullable(Type.String()),
    /** Chatbot-side derived segment (new / loyal / at-risk / lapsed).
     *  Coexists with `lifecycleStage` (CRM canonical) — they're set
     *  by different code paths. Revisit once one is clearly redundant. */
    segment: Nullable(Type.String()),
    /** Denormalised lifetime spend in dollars. Refreshed by background
     *  workers; do not write from request paths. */
    lifetimeValue: Nullable(Type.Number()),
    /** Per-Customer chat-identity FK — bridges to `clawdbot_chat_identity`
     *  so user-scoped memory attachment survives the agent-contact merge. */
    chatIdentityId: Nullable(ApId),
})
export type Customer = Static<typeof Customer>

export const CreateCustomerRequest = Type.Object({
    displayName: Type.String({ minLength: 1 }),
    firstName: Type.Optional(Type.String()),
    lastName: Type.Optional(Type.String()),
    email: Type.Optional(Type.String()),
    phone: Type.Optional(Type.String()),
    locationId: Type.Optional(ApId),
    externalId: Type.Optional(Type.String()),
    tags: Type.Optional(Type.Array(Type.String())),
    lifecycleStage: Type.Optional(Type.Enum(CustomerLifecycleStage)),
    source: Type.Optional(Type.Enum(CustomerSource)),
    notes: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type CreateCustomerRequest = Static<typeof CreateCustomerRequest>

export const UpdateCustomerRequest = Type.Object({
    displayName: Type.Optional(Type.String({ minLength: 1 })),
    firstName: Type.Optional(Type.String()),
    lastName: Type.Optional(Type.String()),
    email: Type.Optional(Type.String()),
    phone: Type.Optional(Type.String()),
    locationId: Type.Optional(Nullable(ApId)),
    externalId: Type.Optional(Type.String()),
    tags: Type.Optional(Type.Array(Type.String())),
    lifecycleStage: Type.Optional(Type.Enum(CustomerLifecycleStage)),
    funnelStageKey: Type.Optional(Nullable(Type.String())),
    followUpBy: Type.Optional(Nullable(Type.String())),
    notes: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type UpdateCustomerRequest = Static<typeof UpdateCustomerRequest>

export const CustomerListQuery = Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
    cursor: Type.Optional(Type.String()),
    lifecycleStage: Type.Optional(Type.Enum(CustomerLifecycleStage)),
    locationId: Type.Optional(ApId),
    search: Type.Optional(Type.String()),
    tag: Type.Optional(Type.String()),
    /**
     * When true, restrict to customers we could actually message —
     * has at least one of email/phone, AND not opted out on any
     * channel. Used as the default Audience view so operators don't
     * see lead-only rows with no contact info when picking who to
     * send to. Pass `false` (or omit) to see every customer.
     */
    messageable: Type.Optional(Type.Boolean()),
})
export type CustomerListQuery = Static<typeof CustomerListQuery>
