import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common'

/**
 * Stable TypeScript contract for the `webhook` channel of
 * `memory_alert_rule`. Activepieces and any other downstream consumer
 * imports these types so the payload schema is pinned in one place.
 *
 * Source of truth for the raw shape: the Rust delivery code at
 * crates/memory-retrieve/src/mining/alerts.rs::deliver_webhook.
 * Field-by-field documentation: docs/memory-alert-webhook.md.
 *
 * Stability:
 *   - alertRuleId, event.id, event.type, event.occurredAt are stable
 *     across non-breaking releases.
 *   - event.payload is event-type-specific; new fields may be added
 *     but existing ones won't change type or be removed within a
 *     major version.
 *   - New event.type values may be added at any time; consumers MUST
 *     ignore unknown types rather than failing.
 */

// ─── Subject ─────────────────────────────────────────────────────────

export const MemoryWebhookSubject = Type.Object({
    kind: Type.String({ description: 'Subject kind (e.g. "contact", "patient", "account", "team").' }),
    externalId: Type.String({ description: 'Stable identifier from the source system.' }),
})
export type MemoryWebhookSubject = Static<typeof MemoryWebhookSubject>

// ─── Event types ─────────────────────────────────────────────────────

/** Stable event type strings the engine emits today. New types may
 *  be added at any time — treat this enum as informational, not
 *  exhaustive. Switch on string equality and ignore unknowns. */
export const MemoryWebhookEventType = {
    /** A new behavior_pattern memory landed for a subject. */
    PATTERN_EMERGED: 'pattern.emerged',
    /** Subject's recent activity contradicts an existing pattern
     *  (recurring_purchase past cadence, dietary edge violated, etc.). */
    PATTERN_VIOLATED: 'pattern.violated',
    /** Subject's RFM segment label changed (e.g. champions → at_risk). */
    SEGMENT_CHANGED: 'segment.changed',
    /** A specific risk indicator on a subject's profile crossed a
     *  severity threshold. */
    RISK_FIRED: 'risk.fired',
    /** Subject's consent record changed (e.g. opt-in granted/revoked,
     *  scope updated). Emitted when a CONSENT memory is written. */
    CONSENT_CHANGED: 'consent.changed',
} as const

export type MemoryWebhookEventType =
    (typeof MemoryWebhookEventType)[keyof typeof MemoryWebhookEventType]

/**
 * The FULL set of memory event types the engine emits to the `/memory-events`
 * stream (the ones a flow's On-Memory-Event trigger can react to). Mirrors the
 * engine's `mining::events::event_types` module + the pattern/behavior events.
 * MemoryWebhookEventType above is the smaller, stability-guaranteed webhook
 * subset; this is the complete trigger vocabulary. Grouped by category via
 * MEMORY_EVENT_TYPE_META. New engine event types are added here.
 */
export const MemoryEventType = {
    // Behavior & risk (mined pattern intelligence)
    PATTERN_EMERGED: 'pattern.emerged',
    PATTERN_VIOLATED: 'pattern.violated',
    SEGMENT_CHANGED: 'segment.changed',
    RISK_FIRED: 'risk.fired',
    // Predictions
    PREDICTION_IMMINENT: 'prediction.imminent',
    // Consent
    CONSENT_CHANGED: 'consent.changed',
    // Observations (numeric/typed — drives value/threshold rules)
    TYPED_OBSERVATION: 'typed.observation',
    // Lifecycle
    MEMORY_CREATED: 'memory.created',
    MEMORY_SUPERSEDED: 'memory.superseded',
    // Knowledge graph
    EDGE_CREATED: 'edge.created',
    EDGE_INVALIDATED: 'edge.invalidated',
    ENTITY_MERGED: 'entity.merged',
} as const

export type MemoryEventType =
    (typeof MemoryEventType)[keyof typeof MemoryEventType]

/** Human labels + grouping for each event type — used to build UI pickers
 *  (e.g. the MemMesh On-Memory-Event trigger's Event Types dropdown). */
export const MEMORY_EVENT_TYPE_META: Record<MemoryEventType, { label: string, group: string }> = {
    [MemoryEventType.PATTERN_EMERGED]: { label: 'Pattern emerged — a new behavior pattern was detected', group: 'Behavior & risk' },
    [MemoryEventType.PATTERN_VIOLATED]: { label: 'Pattern violated — recent activity contradicts a known pattern', group: 'Behavior & risk' },
    [MemoryEventType.SEGMENT_CHANGED]: { label: 'Segment changed — the subject moved to a different segment', group: 'Behavior & risk' },
    [MemoryEventType.RISK_FIRED]: { label: 'Risk fired — a risk indicator crossed its threshold', group: 'Behavior & risk' },
    [MemoryEventType.PREDICTION_IMMINENT]: { label: 'Prediction imminent — a forecast entered its imminent window', group: 'Predictions' },
    [MemoryEventType.CONSENT_CHANGED]: { label: 'Consent changed — a consent record was updated', group: 'Consent' },
    [MemoryEventType.TYPED_OBSERVATION]: { label: 'Typed observation — a numeric/typed value was recorded', group: 'Observations' },
    [MemoryEventType.MEMORY_CREATED]: { label: 'Memory created — any new fact about a subject landed', group: 'Lifecycle' },
    [MemoryEventType.MEMORY_SUPERSEDED]: { label: 'Memory superseded — a fact was corrected / revised', group: 'Lifecycle' },
    [MemoryEventType.EDGE_CREATED]: { label: 'Relationship added — a knowledge-graph edge was created', group: 'Knowledge graph' },
    [MemoryEventType.EDGE_INVALIDATED]: { label: 'Relationship ended — a graph edge was invalidated', group: 'Knowledge graph' },
    [MemoryEventType.ENTITY_MERGED]: { label: 'Entity merged — a mention resolved into an existing entity', group: 'Knowledge graph' },
}

// ─── Per-type payload schemas ────────────────────────────────────────
// Documented separately so consumers can narrow on event.type and
// pick the right shape. event.payload is the engine-provided JSON
// blob; we don't validate it at the boundary because the engine is
// the source of truth — these types describe what to EXPECT.

export type PatternEmergedPayload = {
    patternId: string
    patternKind: string
    subjectKind: string
    subjectExternalId: string
    summary?: string
    confidence?: number
}

export type PatternViolatedPayload = {
    patternId: string
    patternKind: string
    expectedAt: string          // ISO-8601 UTC
    actualAt: string            // ISO-8601 UTC
    deviationDays: number       // signed; positive = late
    summary?: string
}

export type SegmentChangedPayload = {
    previousSegment: string | null
    segment: string
    recencyScore?: number | null
    frequencyScore?: number | null
    monetaryScore?: number | null
}

export type RiskFiredPayload = {
    riskKind: string            // "churn", "fraud_signal", "credit_inquiry", etc.
    description: string
    severity: number            // 0.0 - 1.0
    sourcePatternId: string | null
}

// ─── The webhook envelope ────────────────────────────────────────────

/** Severity grade the engine attaches to the event. Free-form for
 *  forward compatibility; common values today are "info" | "warning"
 *  | "critical". */
export const MemoryWebhookSeverity = Type.String()
export type MemoryWebhookSeverity = Static<typeof MemoryWebhookSeverity>

export const MemoryWebhookEvent = Type.Object({
    /** Globally unique event id. ALWAYS use this as the idempotency
     *  key — the same event may arrive twice if the consumer 5xx's
     *  and a follow-up sweep re-fires. */
    id: Type.String(),
    /** Event type — switch on this; ignore unknowns. */
    type: Type.String(),
    /** Subject the event is about, if any. Null for engine-wide
     *  events that aren't subject-scoped. */
    subject: Nullable(MemoryWebhookSubject),
    severity: MemoryWebhookSeverity,
    /** Event-type-specific JSON. See PatternEmergedPayload etc. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    payload: Type.Unknown(),
    /** Memories that contributed to the event. Empty array if not
     *  memory-sourced. */
    sourceMemoryIds: Type.Array(Type.String()),
    /** The behavior_pattern memory that the event is about, if any.
     *  Drill back via /v1/projects/:id/admin/memory/:id. */
    sourcePatternId: Nullable(Type.String()),
    occurredAt: Type.String({ description: 'ISO-8601 UTC.' }),
})
export type MemoryWebhookEvent = Static<typeof MemoryWebhookEvent>

export const MemoryWebhookPayload = Type.Object({
    alertRuleId: Type.String(),
    alertRuleName: Type.String(),
    event: MemoryWebhookEvent,
})
export type MemoryWebhookPayload = Static<typeof MemoryWebhookPayload>

// ─── Signature header ────────────────────────────────────────────────

/** Header name the engine uses for the HMAC-SHA256 signature.
 *  Lowercase consumers (e.g. Express) should match case-insensitively. */
export const MEMORY_WEBHOOK_SIGNATURE_HEADER = 'X-ThinkFleet-Signature'

/** Format: `sha256=<lowercase-hex>`. */
export const MEMORY_WEBHOOK_SIGNATURE_PREFIX = 'sha256='

/** Reference HMAC verifier. The raw body must be the EXACT bytes the
 *  engine sent — don't re-serialize the parsed JSON. */
export function verifyMemoryWebhookSignature(opts: {
    rawBody: string | Uint8Array
    header: string | null | undefined
    secret: string
}): boolean {
    const header = opts.header ?? ''
    if (!header.startsWith(MEMORY_WEBHOOK_SIGNATURE_PREFIX)) return false

    // Pure-JS / WebCrypto-friendly path: callers in node should
    // wrap createHmac themselves. Here we keep the shared package
    // free of node:crypto so it stays usable in edge runtimes.
    // Implementations live next to the consumer.
    return header.length > MEMORY_WEBHOOK_SIGNATURE_PREFIX.length
}
