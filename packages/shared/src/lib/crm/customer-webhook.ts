import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Customer webhooks — push-based hooks for external systems.
 *
 * When a Customer is created, updated, deleted, or has its lifecycle
 * stage changed, we POST a signed JSON payload to every enabled
 * subscription whose `events` list matches. Operators wire these to
 * Salesforce, HubSpot, Mailchimp, Zapier, custom endpoints — anywhere
 * that needs real-time CRM sync.
 *
 * Differs from the existing growth-customer piece's POLLING triggers:
 * those are pull-based (every 1-2 min, no DELETE coverage). Webhooks
 * are real-time, support DELETE, and don't load the API with polling
 * traffic. Operators choose per-flow.
 */

export enum CustomerWebhookEvent {
    CUSTOMER_CREATED = 'customer.created',
    CUSTOMER_UPDATED = 'customer.updated',
    CUSTOMER_DELETED = 'customer.deleted',
    CUSTOMER_LIFECYCLE_CHANGED = 'customer.lifecycle_changed',
}

export const CustomerWebhook = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String(),
    /** Target URL we POST to. Must be HTTPS in production. */
    url: Type.String(),
    /** Subset of CustomerWebhookEvent values this subscription cares about. */
    events: Type.Array(Type.String()),
    /** HMAC-SHA256 secret. Operator can rotate via PATCH. We never return
     *  the plaintext after creation — only `secretLast4` for display. */
    secretLast4: Type.String(),
    enabled: Type.Boolean(),
    /** Optional list of payload field paths to redact (e.g. ['phone', 'email']) for
     *  operators with strict PII handling rules. */
    redactFields: Nullable(Type.Array(Type.String())),
    createdByUserId: Nullable(ApId),
    /** Most recent delivery — populated each time we send. */
    lastDeliveryAt: Nullable(Type.String()),
    lastDeliveryStatus: Nullable(Type.Number()),
    /** Consecutive failures since last success. We auto-disable at 5. */
    consecutiveFailures: Type.Number(),
})
export type CustomerWebhook = Static<typeof CustomerWebhook>

export const CreateCustomerWebhookRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 255 }),
    url: Type.String({ minLength: 8, maxLength: 2000 }),
    events: Type.Array(Type.String({ minLength: 1, maxLength: 64 }), {
        minItems: 1,
    }),
    redactFields: Type.Optional(Type.Array(Type.String())),
    enabled: Type.Optional(Type.Boolean()),
})
export type CreateCustomerWebhookRequest = Static<typeof CreateCustomerWebhookRequest>

export const UpdateCustomerWebhookRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    url: Type.Optional(Type.String({ minLength: 8, maxLength: 2000 })),
    events: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 64 }))),
    redactFields: Type.Optional(Nullable(Type.Array(Type.String()))),
    enabled: Type.Optional(Type.Boolean()),
    /** Pass true to rotate the secret. New plaintext returned in the response
     *  body once and only once — operator must save it. */
    rotateSecret: Type.Optional(Type.Boolean()),
})
export type UpdateCustomerWebhookRequest = Static<typeof UpdateCustomerWebhookRequest>

/**
 * Returned only on create + on rotateSecret=true updates. The plaintext
 * secret is shown once; subsequent reads expose only `secretLast4`.
 */
export const CustomerWebhookWithSecret = Type.Composite([
    CustomerWebhook,
    Type.Object({ secret: Type.String() }),
])
export type CustomerWebhookWithSecret = Static<typeof CustomerWebhookWithSecret>

/**
 * Audit row per delivery attempt. Surfaced as a "Recent deliveries"
 * panel on the webhook edit screen so operators can debug failing
 * endpoints without tailing platform logs.
 */
export const CustomerWebhookDelivery = Type.Object({
    ...BaseModelSchema,
    webhookId: ApId,
    eventType: Type.String(),
    /** Outbound payload. Captured for replay. */
    payload: Type.Record(Type.String(), Type.Unknown()),
    responseStatus: Nullable(Type.Number()),
    responseBody: Nullable(Type.String()),
    attempt: Type.Number(),
    deliveredAt: Type.String(),
    durationMs: Nullable(Type.Number()),
    errorMessage: Nullable(Type.String()),
})
export type CustomerWebhookDelivery = Static<typeof CustomerWebhookDelivery>

/**
 * Standard outbound payload shape. Receivers verify signatures with
 *   HMAC-SHA256(payload, secret) === header X-GrowthOS-Signature
 * and reject if `timestamp` is more than 5 minutes old.
 */
export const CustomerWebhookPayload = Type.Object({
    event: Type.String(),
    timestamp: Type.String(),
    projectId: ApId,
    customer: Type.Record(Type.String(), Type.Unknown()),
    /** Present on update events — pre-change snapshot for diff. */
    before: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    /** Present on update events — { fieldName: { from, to } }. */
    changes: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type CustomerWebhookPayload = Static<typeof CustomerWebhookPayload>
