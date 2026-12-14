import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common'

/**
 * Lattice — pattern-intelligence shared types.
 *
 * Lattice extracts behavioral patterns from a contact's event stream
 * and emits PATTERN_BREAK contact events when a pattern's expected
 * fire window is missed. Patterns are stored as ClawdbotMemoryItem
 * with `type='behavior_pattern'`, with the structured shape below
 * carried on `metadata`. Pattern-break events ride on the existing
 * AgentContactEventEntity stream with `eventType='pattern_break'`,
 * payload below carried on `eventData`.
 *
 * The seven algorithms — five from the original design doc plus
 * send_time_preference and channel_preference — are listed in
 * BehaviorPatternKind. Each algorithm emits 0 or 1 pattern record per
 * contact per extraction run. A single contact typically has multiple
 * patterns active simultaneously (e.g. recurring_purchase + day_of_week
 * + time_of_day all describing Sarah's Friday-pizza routine).
 */

export enum BehaviorPatternKind {
    /** Inter-purchase interval forms a tight mode (e.g. every 7 days). */
    RECURRING_PURCHASE = 'recurring_purchase',
    /** ≥ 50% of purchases land on one weekday. */
    DAY_OF_WEEK = 'day_of_week',
    /** Hour-of-day clusters in a narrow span. */
    TIME_OF_DAY = 'time_of_day',
    /** Single product/category dominates the contact's basket. */
    PRODUCT_PREFERENCE = 'product_preference',
    /** Two products consistently co-occur in the same order. */
    BUNDLE = 'bundle',
    /** Engagement (open / click) clusters at a per-contact hour. Drives
     *  dispatch send-time optimization — pattern-break messages fire at
     *  the contact's preferred hour, not immediately. */
    SEND_TIME_PREFERENCE = 'send_time_preference',
    /** One channel dominates the contact's engagement (SMS open 95%,
     *  email open 5%). Pattern-break dispatch routes via the preferred
     *  channel even if the engagement rule lists multiple. */
    CHANNEL_PREFERENCE = 'channel_preference',
    /** Reserved — pre-emptive break prediction (v2). Leading-signal
     *  model emits this when a recurring pattern is 2-3 days from
     *  predicted break. PPA-41 strengthening claim. */
    CHURN_RISK = 'churn_risk',
    /** Reserved — operator-defined elasticity signal (v3). */
    PRICE_SENSITIVITY = 'price_sensitivity',
}

/** Day-of-week, 0 = Sunday … 6 = Saturday. */
export const DayOfWeek = Type.Union([
    Type.Literal(0), Type.Literal(1), Type.Literal(2), Type.Literal(3),
    Type.Literal(4), Type.Literal(5), Type.Literal(6),
])
export type DayOfWeek = Static<typeof DayOfWeek>

export const BehaviorPatternCadence = Type.Object({
    /** Modal interval in days, e.g. 7 for weekly. */
    periodDays: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
    /** Modal weekday, when day_of_week is part of the pattern. */
    dayOfWeek: Type.Optional(DayOfWeek),
    /** Modal hour-of-day in HH:MM (contact timezone). */
    timeOfDayLocal: Type.Optional(Type.String()),
    /** IANA timezone the cadence is anchored to, e.g. "America/Chicago".
     *  Falls back to project default when unknown. */
    timezone: Type.Optional(Type.String()),
})
export type BehaviorPatternCadence = Static<typeof BehaviorPatternCadence>

/** Suggested offer that engagement-rule templates can hydrate against. */
export const BehaviorPatternSuggestedOffer = Type.Object({
    amount: Type.Number({ minimum: 0 }),
    currency: Type.String({ minLength: 3, maxLength: 3 }),
})
export type BehaviorPatternSuggestedOffer = Static<typeof BehaviorPatternSuggestedOffer>

/**
 * Pattern-specific shape on `clawdbot_memory_item.metadata` when
 * `type='behavior_pattern'`. Read by the monitor + the retrieval API +
 * engagement templates (via eventData on pattern-break events).
 */
export const BehaviorPatternMetadata = Type.Object({
    patternKind: Type.Enum(BehaviorPatternKind),
    contactId: Type.String(),
    /** Products (or categories) the pattern references. External IDs
     *  align with the commerce module's product canonical id. */
    productExternalIds: Type.Optional(Type.Array(Type.String())),
    /** Channel id when patternKind = CHANNEL_PREFERENCE. */
    preferredChannel: Type.Optional(Type.String()),
    cadence: Type.Optional(BehaviorPatternCadence),
    /** 0..1. Mode_count / total_intervals for periodicity; peak_coverage
     *  for histogram-based kinds. */
    confidence: Type.Number({ minimum: 0, maximum: 1 }),
    /** Number of supporting events. Surfaced in the attribution panel. */
    observationCount: Type.Number({ minimum: 0 }),
    /** Window the extractor scanned. 90 days is the v1 default. */
    observationWindowDays: Type.Number({ minimum: 1, maximum: 365 }),
    /** Last event that contributed to the pattern. */
    lastObservedAt: Type.String(),
    /** Next predicted fire time. Null for non-temporal patterns
     *  (PRODUCT_PREFERENCE, CHANNEL_PREFERENCE, BUNDLE). */
    nextExpectedAt: Nullable(Type.String()),
    /** How long after nextExpectedAt the monitor waits before emitting a
     *  pattern-break event. Default 120 for time-of-day patterns. */
    toleranceMinutes: Type.Optional(Type.Number({ minimum: 0, maximum: 1440 })),
    /** Predicted revenue impact of the pattern firing (or breaking).
     *  Computed at extract time as average_order_value × redemption_rate.
     *  Powers the operator's "$-at-risk" ranking in the break queue. */
    suggestedOffer: Type.Optional(BehaviorPatternSuggestedOffer),
    /** Average order value seen for this pattern's qualifying purchases.
     *  Used by the monitor to compute revenue-at-risk on emission. */
    averageOrderValue: Type.Optional(Type.Number({ minimum: 0 })),
    averageOrderCurrency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
    /** Set false when a stronger pattern supersedes (or N consecutive
     *  misses retire the pattern — N=3 by default). The monitor skips
     *  inactive patterns. */
    active: Type.Boolean(),
    /** Consecutive missed windows. Reset on observation; on >= 3
     *  the pattern auto-deactivates. */
    consecutiveMisses: Type.Optional(Type.Number({ minimum: 0 })),
})
export type BehaviorPatternMetadata = Static<typeof BehaviorPatternMetadata>

/**
 * Shape carried on `agent_contact_event.eventData` when
 * `eventType='pattern_break'`. Engagement-rule templates read this
 * directly via {{ eventData.patternSummary }} / {{ eventData.revenueAtRisk }}.
 */
export const PatternBreakEventData = Type.Object({
    /** FK → clawdbot_memory_item id of the pattern record. */
    patternMemoryId: Type.String(),
    patternKind: Type.Enum(BehaviorPatternKind),
    contactId: Type.String(),
    /** When the pattern was expected to fire (ISO). */
    expectedAt: Type.String(),
    toleranceMinutes: Type.Number({ minimum: 0, maximum: 1440 }),
    /** Human-readable rendering of the pattern for template hydration.
     *  e.g. "usually orders Friday ~18:00 (85% confidence, 12 obs)". */
    patternSummary: Type.String(),
    /** Predicted revenue impact of the missed pattern firing. Operator's
     *  break queue is ranked by this descending. */
    revenueAtRisk: Type.Optional(Type.Number({ minimum: 0 })),
    revenueAtRiskCurrency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
    /** Bake the offer into the event so templates have a deterministic
     *  default ("here's $5 off") without re-reading the pattern. */
    suggestedOffer: Type.Optional(BehaviorPatternSuggestedOffer),
    /** Nth consecutive miss. Engagement rules can branch on this
     *  ("first miss: $5 off, third miss: $15 off"). */
    consecutiveMisses: Type.Number({ minimum: 1 }),
})
export type PatternBreakEventData = Static<typeof PatternBreakEventData>

// ─── REST DTOs ───────────────────────────────────────────────────────

export const ExtractPatternsRequest = Type.Object({
    /** When provided, run extraction only for this contact. Omit to
     *  fan out across every contact with recent events in the project. */
    contactId: Type.Optional(Type.String()),
    /** How far back the extractor scans event history. */
    windowDays: Type.Optional(Type.Number({ minimum: 7, maximum: 365 })),
    /** Bypass the "skip if already extracted in last N hours" cache. */
    force: Type.Optional(Type.Boolean()),
    /**
     * Activity source. Defaults to `memories` for memory.thinkfleet.ai
     * (mines from clawdbot_memory_item rows of type event/observation/
     * interaction via the Rust engine). `contact_events` keeps the
     * legacy TS path that mines from clawdbot_contact_event.
     */
    source: Type.Optional(Type.Union([
        Type.Literal('memories'),
        Type.Literal('contact_events'),
    ])),
    /**
     * Restrict mining to one subject. Subject-agnostic shape; only
     * meaningful when `source: 'memories'`. Ignored for the legacy
     * contact_events path.
     */
    subject: Type.Optional(Type.Object({
        kind: Type.String(),
        externalId: Type.String(),
    })),
})
export type ExtractPatternsRequest = Static<typeof ExtractPatternsRequest>

export const ExtractPatternsResponse = Type.Object({
    contactsScanned: Type.Number(),
    patternsExtracted: Type.Number(),
    patternsSuperseded: Type.Number(),
    durationMs: Type.Number(),
})
export type ExtractPatternsResponse = Static<typeof ExtractPatternsResponse>

export const MonitorTickResponse = Type.Object({
    patternsChecked: Type.Number(),
    breaksEmitted: Type.Number(),
    durationMs: Type.Number(),
})
export type MonitorTickResponse = Static<typeof MonitorTickResponse>

export const MonitorStatusResponse = Type.Object({
    lastTickAt: Nullable(Type.String()),
    lastTickDurationMs: Nullable(Type.Number()),
    patternsDue: Type.Number(),
    activePatternCount: Type.Number(),
})
export type MonitorStatusResponse = Static<typeof MonitorStatusResponse>

/**
 * Rich bundle returned by `GET /contacts/:contactId/context` —
 * the per-contact subgraph engagement-rule templates and chat
 * agents hydrate against. Returned by the super-memory retrieval
 * crate in PR 4; PR 1 ships the contract.
 */
/**
 * Aggregated behavior metrics for the contact-detail "Memory Profile"
 * surface. Computed at fetch time from the contact's full event
 * history (not just the recentEvents slice).
 */
export const ContactBehaviorStats = Type.Object({
    /** Count of all ContactEvents for the contact. */
    totalEvents: Type.Number(),
    /** Subset of totalEvents that look like orders/purchases
     *  (eventType matches order|purchase|delivery|payment). */
    totalOrders: Type.Number(),
    /** Average $-amount across order events that carry an amount.
     *  null when no priced events. */
    avgOrderValue: Nullable(Type.Number()),
    /** Sum of $-amounts across order events. */
    lifetimeValue: Type.Number(),
    /** Currency of the lifetime value (first non-null currency seen,
     *  defaults to USD). */
    currency: Type.String(),
    /** Whole days since the most recent event. null when no events. */
    daysSinceLastEvent: Nullable(Type.Number()),
    /** Days since the most recent order/purchase event specifically. */
    daysSinceLastOrder: Nullable(Type.Number()),
    /** ISO timestamp of the earliest event. */
    firstSeenAt: Nullable(Type.String()),
    /** ISO timestamp of the most recent event. */
    lastSeenAt: Nullable(Type.String()),
    /** Modal weekday of order events ("Saturday", "Friday", etc.). */
    usualWeekday: Nullable(Type.String()),
    /** Cadence label derived from inter-order intervals:
     *  "weekly" | "bi-weekly" | "monthly" | "quarterly" | "occasional". */
    frequencyLabel: Nullable(Type.String()),
    /** Avg days between consecutive order events. */
    avgDaysBetweenOrders: Nullable(Type.Number()),
    /** Distinct `source` values across all events. */
    activeChannels: Type.Array(Type.String()),
    /** Number of active behavior patterns from Lattice. */
    patternCount: Type.Number(),
})
export type ContactBehaviorStats = Static<typeof ContactBehaviorStats>

export const LatticeContextBundle = Type.Object({
    contactId: Type.String(),
    /** Active patterns (BehaviorPatternMetadata) for the contact. */
    activePatterns: Type.Array(Type.Unknown()),
    /** Recent ContactEvents, newest first, capped at 50. */
    recentEvents: Type.Array(Type.Unknown()),
    /** Recent memories scoped to the contact, capped at 20. */
    recentMemories: Type.Array(Type.Unknown()),
    /** Aggregated behavior metrics for the Memory Profile card. */
    behaviorStats: Type.Optional(ContactBehaviorStats),
    /** Subgraph of memory_entity + memory_edge reachable from the
     *  contact within 2 hops. Optional in v1, populated in PR 4. */
    subgraph: Type.Optional(Type.Object({
        entities: Type.Array(Type.Unknown()),
        edges: Type.Array(Type.Unknown()),
    })),
    /** Server-side timestamp the bundle was assembled at. */
    assembledAt: Type.String(),
    /** Optional bi-temporal cut. When set, every section reflects what
     *  was known at this point in time. */
    asOf: Type.Optional(Type.String()),
})
export type LatticeContextBundle = Static<typeof LatticeContextBundle>

// ─── Offer copy generation (v1.5 — AI-generated winback messages) ───

export const GenerateOfferCopyRequest = Type.Object({
    /** PATTERN_BREAK contact-event id to generate copy for. The service
     *  loads the event's payload (revenue at risk, suggested offer,
     *  pattern summary) to ground the LLM prompt. */
    eventId: Type.String(),
})
export type GenerateOfferCopyRequest = Static<typeof GenerateOfferCopyRequest>

export const OfferCopyVariant = Type.Object({
    tone: Type.Union([
        Type.Literal('concise'),
        Type.Literal('friendly'),
        Type.Literal('urgent'),
    ]),
    body: Type.String(),
})
export type OfferCopyVariant = Static<typeof OfferCopyVariant>

export const GenerateOfferCopyResponse = Type.Object({
    eventId: Type.String(),
    contactId: Type.String(),
    patternKind: Type.String(),
    variants: Type.Array(OfferCopyVariant),
})
export type GenerateOfferCopyResponse = Static<typeof GenerateOfferCopyResponse>

// ─── Winback send (operator-driven from the Break Queue) ─────────────

/**
 * Operator picked a variant in the Suggested Winback dialog and clicked
 * Send. Routes through the existing engagement-rule executor so the same
 * delivery flow / opt-out checks / dispatch logging that power the
 * autonomous winback path also cover the manual one — no parallel send
 * pipeline. The chosen variant text overrides the rule's template body
 * for this single dispatch.
 */
export const SendWinbackRequest = Type.Object({
    /** Variant tone the operator picked — recorded on the event payload
     *  for analytics ("which tone wins more recoveries"). */
    variant: Type.Union([
        Type.Literal('concise'),
        Type.Literal('friendly'),
        Type.Literal('urgent'),
    ]),
    /** Body text the operator chose. Already includes the promo code
     *  baked in by the offer-copy generator, so the winback path skips
     *  the promo-provider phase entirely (no new code minted). */
    copyText: Type.String({ minLength: 1, maxLength: 2000 }),
    /** Channel to send on. Operator override; defaults in the dialog
     *  to the contact's `channel_preference` pattern when present. */
    channel: Type.String({ minLength: 1, maxLength: 32 }),
    /** Optional override of which engagement rule to fire. When omitted
     *  the service picks the first enabled rule listening for
     *  `pattern_break` in the project. */
    engagementRuleId: Type.Optional(Type.String()),
})
export type SendWinbackRequest = Static<typeof SendWinbackRequest>

export const SendWinbackResponse = Type.Object({
    eventId: Type.String(),
    contactId: Type.String(),
    /** Engagement-execution row created for this dispatch. */
    executionId: Type.String(),
    /** Which engagement rule actually fired. */
    engagementRuleId: Type.String(),
    /** ISO-8601 timestamp the send was queued. */
    sentAt: Type.String(),
    /** True when the call was a no-op because the event was already
     *  sent — the existing executionId / sentAt are returned. */
    alreadySent: Type.Boolean(),
})
export type SendWinbackResponse = Static<typeof SendWinbackResponse>

// ─── Pre-emptive prediction (PPA-41 claim 3) ─────────────────────────

/**
 * Shape carried on `agent_contact_event.eventData` when
 * `eventType='pattern_at_risk'`. Lattice's prediction layer emits
 * these 1-5 days BEFORE the predicted pattern break so engagement
 * rules can fire pre-emptive outreach while the customer is still
 * recoverable.
 *
 * v1 uses a heuristic risk-score (engagement decay + purchase delay
 * + days-until-expected). v2 swaps the heuristic for a leading-signal
 * classifier trained on historical pattern_break events.
 */
export const PatternAtRiskEventData = Type.Object({
    /** FK → clawdbot_memory_item id of the source pattern record. */
    patternMemoryId: Type.String(),
    patternKind: Type.Enum(BehaviorPatternKind),
    contactId: Type.String(),
    /** When the pattern is predicted to fire (the same nextExpectedAt
     *  the monitor would later report a break against). */
    expectedAt: Type.String(),
    /** How many days ahead of the expected fire we're emitting. Always
     *  positive — the monitor (not this service) handles the post-fire
     *  window. */
    horizonDays: Type.Number({ minimum: 0, maximum: 14 }),
    /** Composite risk score 0..1. Above the threshold → emit. */
    riskScore: Type.Number({ minimum: 0, maximum: 1 }),
    /** Per-component breakdown so templates + the operator UI can
     *  render *why* the customer is at risk. */
    riskFactors: Type.Object({
        engagementDecay: Type.Number({ minimum: 0, maximum: 1 }),
        purchaseDelay: Type.Number({ minimum: 0, maximum: 1 }),
        proximityToExpected: Type.Number({ minimum: 0, maximum: 1 }),
    }),
    /** Human-readable rendering for template hydration. */
    patternSummary: Type.String(),
    /** Same revenue-at-risk economics as pattern_break — the operator
     *  break queue ranks both event types by this value. */
    revenueAtRisk: Type.Optional(Type.Number({ minimum: 0 })),
    revenueAtRiskCurrency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
    suggestedOffer: Type.Optional(BehaviorPatternSuggestedOffer),
})
export type PatternAtRiskEventData = Static<typeof PatternAtRiskEventData>

export const PredictionTickResponse = Type.Object({
    patternsScored: Type.Number(),
    atRiskEmitted: Type.Number(),
    skippedAlreadyClaimed: Type.Number(),
    durationMs: Type.Number(),
})
export type PredictionTickResponse = Static<typeof PredictionTickResponse>
