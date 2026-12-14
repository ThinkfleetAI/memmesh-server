import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { ContactEventType } from './clawdbot-contact-event'
import { ContactSegment } from './clawdbot-contact'
import { EventCondition } from './clawdbot-event-condition'

export enum EngagementTriggerType {
    SCHEDULE = 'schedule',
    EVENT = 'event',
    ABSENCE = 'absence',
}

export enum EngagementActionType {
    GENERATE_OFFER = 'generate_offer',
    SEND_REMINDER = 'send_reminder',
    RE_ENGAGE = 're_engage',
    CUSTOM = 'custom',
    /**
     * Instead of running an internal agent, emit an event (webhook POST) that
     * a flow can pick up. The flow is responsible for: generating the promo
     * code from an external system, rendering the message template with the
     * contact profile + promo data, and delivering via Twilio/SendGrid/etc.
     */
    DISPATCH_FLOW_EVENT = 'dispatch_flow_event',
    /**
     * Fire a review request through the existing review-requests module
     * (SMS or email, with the project's saved template + GBP redirect
     * url). Replaces the prompt-render → delivery-flow pipeline for this
     * dispatch — the review_request IS the message. Used by the
     * "Post-purchase review request" preset which triggers on PURCHASE
     * events to close the lifecycle loop (purchase → review → repeat).
     */
    REQUEST_REVIEW = 'request_review',
}

export enum EngagementChannel {
    SMS = 'sms',
    EMAIL = 'email',
    WHATSAPP = 'whatsapp',
    WEBCHAT = 'webchat',
}

export enum TriggerMode {
    MANUAL = 'manual',
    CRON = 'cron',
    AI_HEARTBEAT = 'ai-heartbeat',
}

export const ScheduleTriggerConfig = Type.Object({
    type: Type.Literal(EngagementTriggerType.SCHEDULE),
    cronExpression: Type.String(),
    timezone: Type.Optional(Type.String()),
})
export type ScheduleTriggerConfig = Static<typeof ScheduleTriggerConfig>

export const EventTriggerConfig = Type.Object({
    type: Type.Literal(EngagementTriggerType.EVENT),
    eventType: Type.String({ minLength: 1, maxLength: 64 }),
})
export type EventTriggerConfig = Static<typeof EventTriggerConfig>

export const AbsenceTriggerConfig = Type.Object({
    type: Type.Literal(EngagementTriggerType.ABSENCE),
    eventType: Type.String({ minLength: 1, maxLength: 64 }),
    absenceDays: Type.Number({ minimum: 1 }),
    checkCronExpression: Type.String(),
    timezone: Type.Optional(Type.String()),
})
export type AbsenceTriggerConfig = Static<typeof AbsenceTriggerConfig>

export const TriggerConfig = Type.Union([
    ScheduleTriggerConfig,
    EventTriggerConfig,
    AbsenceTriggerConfig,
])
export type TriggerConfig = Static<typeof TriggerConfig>

export { EventCondition, EventConditionOperator } from './clawdbot-event-condition'

export const ContactFilter = Type.Object({
    tags: Type.Optional(Type.Array(Type.String())),
    segments: Type.Optional(Type.Array(Type.Enum(ContactSegment))),
    minLifetimeValue: Type.Optional(Type.Number()),
    maxLifetimeValue: Type.Optional(Type.Number()),
    lastInteractionBeforeDays: Type.Optional(Type.Number()),
    /**
     * Rich audience event-condition filters. Each entry is AND'd.
     * Supersedes `eventAbsence` (kept below for backward compat on saved rules).
     */
    eventConditions: Type.Optional(Type.Array(EventCondition)),
    /**
     * @deprecated Use `eventConditions` with operator=ABSENT_IN_LAST_DAYS.
     * Still accepted on input for existing saved rules; converted at read time.
     */
    eventAbsence: Type.Optional(Type.Array(Type.Object({
        eventType: Type.String(),
        withinDays: Type.Number({ minimum: 1, maximum: 3650 }),
    }))),
})
export type ContactFilter = Static<typeof ContactFilter>

export const ActionConfig = Type.Object({
    actionType: Type.Enum(EngagementActionType),
    channel: Type.Enum(EngagementChannel),
    /**
     * Legacy — used by CUSTOM/GENERATE_OFFER/SEND_REMINDER/RE_ENGAGE as the
     * prompt text passed into the internal agent. Kept for backwards compat.
     * New rules should prefer messageTemplateId (below).
     */
    promptTemplate: Type.String(),
    /**
     * Reference to a message_template row. When set, the renderer hydrates
     * the template with contact profile + promo context and uses the
     * rendered string as the agent prompt (or webhook payload body).
     */
    messageTemplateId: Type.Optional(Type.String()),
    /**
     * For DISPATCH_FLOW_EVENT: URL we POST the engagement payload to.
     * Typically an Activepieces catch-webhook trigger URL. Owned by the
     * customer; consent/opt-out happens inside the flow.
     *
     * webhookUrl and linkedFlowId are not mutually exclusive — if both
     * are set, both fire. Usual pattern is to use one or the other.
     */
    webhookUrl: Type.Optional(Type.String()),
    /**
     * For DISPATCH_FLOW_EVENT: directly start a flow run inside the same
     * project. The flow must have the `engagement-rule-dispatched`
     * trigger from the customer-engagement piece as its trigger step.
     *
     * Preferred over webhookUrl for internal flows — no URL copy/paste,
     * authenticated by default, deterministic routing.
     */
    linkedFlowId: Type.Optional(Type.String()),
    /**
     * Optional bearer token appended to webhookUrl POSTs as Authorization.
     * Ignored for linkedFlowId (internal auth is implicit).
     */
    webhookAuthToken: Type.Optional(Type.String()),
    /**
     * Rule-level override for the project's default promo provider flow.
     * When set, the engagement executor calls this flow synchronously BEFORE
     * template rendering and merges its return value into the renderer's
     * extras under the `promotion.*` namespace. The flow is responsible for
     * generating the discount code from an external system, computing
     * expiry, and optionally returning a QR code URL.
     *
     * If null, the project-level engagement_settings.defaultPromoProviderFlowId
     * is used. If both are null, no promo step runs and `{promotion.*}`
     * placeholders render as unresolved.
     */
    promoProviderFlowId: Type.Optional(Type.String()),
    /**
     * Rule-level override for the project's default delivery flow.
     * When set, the engagement executor calls this flow synchronously AFTER
     * template rendering and BEFORE the internal-agent / webhook /
     * linked-flow sinks. The flow is responsible for delivering the rendered
     * message via Twilio/SendGrid/etc and optionally registering the promo
     * code with the vendor.
     *
     * If null, the project-level engagement_settings.defaultDeliveryFlowId
     * is used. If both are null, no delivery step runs (the rule still
     * fires the configured sinks).
     */
    deliveryFlowId: Type.Optional(Type.String()),
    /**
     * Rule-level override for the project's default vendor register flow.
     * Reserved hook for posting the sent code back to the vendor's system
     * without going through the delivery flow. Stub for now — the field is
     * persisted but the executor does not call it yet.
     */
    vendorRegisterFlowId: Type.Optional(Type.String()),
    /**
     * When true and the trigger is a pattern_break or pattern_at_risk
     * EVENT, the engagement executor generates LLM copy per-recipient
     * (via lattice-offer-copy-service, which already injects the
     * chatbot's brand voice) and uses it as the delivery body —
     * skipping the static prompt template. Pairs naturally with the
     * "Pattern break winback (Lattice)" preset, which has no useful
     * static template anyway. False/unset: the rule renders its
     * template as before. Other trigger types ignore this flag.
     */
    useAiCopy: Type.Optional(Type.Boolean()),
    /**
     * Which AI variant to pick when useAiCopy=true. Falls back to
     * 'friendly' when unset. Operators picking 'concise' want
     * SMS-tight copy; 'urgent' adds scarcity flavor; 'friendly' is
     * the warm middle ground.
     */
    aiCopyTone: Type.Optional(Type.Union([
        Type.Literal('concise'),
        Type.Literal('friendly'),
        Type.Literal('urgent'),
    ])),
    /**
     * Guardrail: when set, autonomous AI-copy sends only fire when
     * the pattern event's revenueAtRisk is at least this many units
     * of the event's currency. Below the threshold the rule creates
     * an Agent Task instead — the operator's existing copilot queue
     * shows the row for human review. Unset = no threshold; every
     * AI-copy fire ships autonomously.
     */
    minRevenueAtRiskForAutoSend: Type.Optional(Type.Number({ minimum: 0 })),
    /**
     * Rule-level overrides for the project's per-hook timeouts and
     * fail-open switches. When unset, the engagement executor falls back
     * to engagement_settings.{promoProviderTimeoutMs,deliveryTimeoutMs,
     * failOpenOnPromoError,failOpenOnDeliveryError}.
     *
     * Allows two rules in the same project to disagree about how long to
     * wait on their respective promo/delivery flows and how aggressively
     * to fail open. Common pattern: a low-stakes "Thursday pizza
     * reminder" sets failOpenOnPromoError=true so the message still goes
     * out without a code, while a high-stakes "loyalty milestone" rule
     * sets it false so a broken promo provider aborts the dispatch
     * entirely rather than send a placeholder.
     */
    promoProviderTimeoutMs: Type.Optional(Type.Number({ minimum: 1000, maximum: 120000 })),
    deliveryTimeoutMs: Type.Optional(Type.Number({ minimum: 1000, maximum: 120000 })),
    vendorRegisterTimeoutMs: Type.Optional(Type.Number({ minimum: 1000, maximum: 120000 })),
    failOpenOnPromoError: Type.Optional(Type.Boolean()),
    failOpenOnDeliveryError: Type.Optional(Type.Boolean()),
    failOpenOnVendorRegisterError: Type.Optional(Type.Boolean()),
})
export type ActionConfig = Static<typeof ActionConfig>

export const ClawdbotEngagementRule = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    chatbotId: ApId,
    name: Type.String(),
    description: Nullable(Type.String()),
    triggerConfig: TriggerConfig,
    contactFilter: ContactFilter,
    actionConfig: ActionConfig,
    triggerMode: Type.Enum(TriggerMode),
    enabled: Type.Boolean(),
    lastRunAt: Nullable(Type.String()),
    nextRunAt: Nullable(Type.String()),
    executionCount: Type.Number(),
    createdById: Nullable(Type.String()),
})
export type ClawdbotEngagementRule = Static<typeof ClawdbotEngagementRule>

export enum EngagementOutcome {
    SENT = 'sent',
    DELIVERED = 'delivered',
    REPLIED = 'replied',
    CONVERTED = 'converted',
    IGNORED = 'ignored',
    FAILED = 'failed',
    /** Customer submitted a non-NPS survey response (CSAT, open-text,
     *  multiple-choice). Lattice consumes this as a per-contact
     *  engagement signal. Metadata carries `{ surveyId }`. */
    SURVEY_RESPONSE = 'survey_response',
    /** Customer answered an NPS question. Metadata carries
     *  `{ surveyId, npsScore }`. Separate outcome so Lattice can rank
     *  per-contact satisfaction signal distinct from generic
     *  engagement. */
    NPS_RESPONSE = 'nps_response',
}

export const EngagementOutcomeRecord = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    ruleId: ApId,
    executionId: Nullable(ApId),
    contactId: Nullable(Type.String()),
    outcome: Type.Enum(EngagementOutcome),
    occurredAt: Type.String(),
    metadata: Nullable(Type.Unknown()),
})
export type EngagementOutcomeRecord = Static<typeof EngagementOutcomeRecord>

export const RecordEngagementOutcomeRequest = Type.Object({
    executionId: Type.Optional(Type.String()),
    contactId: Type.Optional(Type.String()),
    outcome: Type.Enum(EngagementOutcome),
    metadata: Type.Optional(Type.Unknown()),
})
export type RecordEngagementOutcomeRequest = Static<typeof RecordEngagementOutcomeRequest>

export const CreateEngagementRuleRequest = Type.Object({
    chatbotId: Type.String(),
    name: Type.String({ minLength: 1, maxLength: 200 }),
    description: Type.Optional(Type.String()),
    triggerConfig: TriggerConfig,
    contactFilter: ContactFilter,
    actionConfig: ActionConfig,
    triggerMode: Type.Optional(Type.Enum(TriggerMode)),
    enabled: Type.Optional(Type.Boolean()),
})
export type CreateEngagementRuleRequest = Static<typeof CreateEngagementRuleRequest>

export const UpdateEngagementRuleRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    description: Nullable(Type.String()),
    triggerConfig: TriggerConfig,
    contactFilter: ContactFilter,
    actionConfig: ActionConfig,
    triggerMode: Type.Enum(TriggerMode),
    enabled: Type.Boolean(),
}))
export type UpdateEngagementRuleRequest = Static<typeof UpdateEngagementRuleRequest>
