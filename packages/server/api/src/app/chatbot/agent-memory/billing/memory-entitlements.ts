/*
 * MemMesh commercial licensing & entitlement enforcement.
 * Licensed under the Elastic License 2.0 (see licenses/ELASTIC-LICENSE-2.0.txt and LICENSING.md).
 * Copyright ThinkFleet. Source-available, not MIT.
 */
/**
 * Single source of truth for ThinkFleet Memory entitlement contract with Lago.
 *
 * Lago plans MUST attach features by these `code` strings. Lago meters MUST be
 * defined with these `code` strings. The four plan codes here MUST match the
 * Lago `plan.code` values in lago-api.
 *
 * Identity model: Lago customer = owner email; entitlements union across all
 * active subscriptions for that email (see lago-billing-bridge.service.ts).
 *
 * Numeric privileges follow the standard convention:
 *   - `limit`             — hard cap on a stock quantity (e.g. subjects, active triggers).
 *   - `included_monthly`  — flow quantity included per billing period (e.g. predictions, events).
 *   - `retention_days`    — duration cap in days (e.g. audit retention).
 *   - Absent privilege    — "unlimited" by our convention.
 *   - Feature not attached → access denied.
 */

/** Lago feature codes — the strings Lago plans attach as `entitlement.code`. */
export const MemoryFeature = {
    // Stock limits (privilege: `limit`)
    SUBJECTS: 'memory.subjects',
    ACTIVE_TRIGGERS: 'memory.active_triggers',
    // Seeded into Lago and attached to every plan since the first seed, but
    // missing from this list until the vocabulary check went in — so nothing
    // server-side could name it without hardcoding the string.
    PROJECTS: 'memory.projects',

    // Flow limits (privilege: `included_monthly`)
    EVENTS_INGESTED: 'memory.events_ingested',
    PREDICTIONS: 'memory.predictions',
    // Marketplace: bundled per-month allowance of brain-consumption calls (calls
    // to a published brain over the Router). Distinct from mesh_router_calls so
    // seller revenue attribution (MR-14) can sum brain_calls by brain_id without
    // generic hosted-connect noise. Per-BUYER access to specific brains
    // (memory.brain.<id>) arrives with the buyer model (MR-14).
    BRAIN_CALLS: 'memory.brain_calls',

    // Verticals (boolean attach = enabled)
    HEALTH_VERTICAL: 'memory.health_vertical',
    FINANCE_VERTICAL: 'memory.finance_vertical',

    // Neuro-symbolic memory (boolean attach = enabled). Placeholder only —
    // NOT yet enforced anywhere. Will gate the paid slice of the
    // neuro-symbolic layer: prediction-error reconsolidation, salience
    // encoding, and continuous (LLM episodic→semantic) consolidation.
    // The currently-shipped pieces (access-reinforcement strength and the
    // scheduled dedup+decay consolidation pass) are NOT gated by this.
    NEUROSYMBOLIC: 'memory.neurosymbolic',

    // Compliance & access control (boolean attach = enabled)
    COMPLIANCE: 'memory.compliance',
    SSO: 'memory.sso',

    // Model spend. Every LLM/embedding path charges against this bundle, so a
    // free user can't sit on /context/batch or /embeddings/backfill and burn
    // our inference budget without limit.
    INFERENCE_UNITS: 'memory.inference_units',

    // System fine-tuning — write access to the per-project knobs: the retrieval
    // weight blend (Tuning page sliders) and the request defaults for predict /
    // context / retrieval / dedup. Reads are open on every plan; only
    // persisting an override is gated (boolean attach).
    TUNING: 'memory.tuning',

    // Sync to the SaaS — the scope gate, and the thing a paid plan actually
    // sells. Free is one machine; paid is many machines and, above that, many
    // people. Mirrors the engine's `license::Feature::Sync`
    // (crates/license/src/features.rs), whose `min_tier` is Pro — Lago plan
    // `memory-starter` — so a client-side licence check and this server-side
    // check answer the same question and name the same plan.
    //
    // This is the ONE paid capability where the server is genuinely in the
    // loop. `memory_predict` and friends are local compute on the customer's
    // machine: gating them client-side raises the cost of cheating and nothing
    // more. Sync cannot be patched around, because we are the other end of it.
    // Enforced at POST /push and POST /bind — NOT at GET /pull; see
    // memory-sync-controller.ts for why the asymmetry is deliberate.
    SYNC: 'memory.sync',

    // Hosted Mesh Router — the hosted, authenticated remote-MCP surface.
    // Boolean attach = the platform may connect any MCP client to its memory
    // over the hosted `/mcp-server/http` endpoint. Absent → local stdio only.
    // Gated at the hosted MCP entry (mcp-service.buildServer); metered per
    // tools/call via MESH_ROUTER_CALLS. See docs/mesh-router-runbook.md §10/§13.
    MESH_ROUTER: 'memory.mesh_router',

    // Deployment options (boolean attach = enabled)
    ON_DEVICE: 'memory.on_device',
    VPC_DEPLOYMENT: 'memory.vpc_deployment',

    // Audit (privilege: `retention_days`)
    AUDIT_RETENTION: 'memory.audit_retention',
} as const

export type MemoryFeature = (typeof MemoryFeature)[keyof typeof MemoryFeature]

/** Standard privilege codes used by Memory entitlements. */
export const MemoryPrivilege = {
    LIMIT: 'limit',
    INCLUDED_MONTHLY: 'included_monthly',
    RETENTION_DAYS: 'retention_days',
} as const

/**
 * Lago billable-metric codes — the strings we send on `events.report()` when
 * a quota-consuming action happens. These MUST be defined as Billable Metrics
 * in Lago with these exact codes.
 *
 * Convention: `memory.<metric>.used`. The corresponding entitlement is
 * `memory.<metric>` with `included_monthly` privilege.
 */
export const MemoryMeter = {
    EVENTS_INGESTED: 'memory.events_ingested.used',
    PREDICTIONS: 'memory.predictions.used',
    // Each hosted MCP `tools/call` served by the Mesh Router increments this by
    // 1. Access is gated by the boolean MESH_ROUTER feature; this meter records
    // usage for billing (bundled-calls/overage per tier is deferred — needs
    // COGS sign-off, runbook §7). Events carry a `project_id` property.
    MESH_ROUTER_CALLS: 'memory.mesh_router_calls.used',
    // Each tools/call served against a published brain (brain-consumption
    // surface). Events carry `project_id` (the caller) and `brain_id`, so
    // usage is attributable per brain for seller revenue share (runbook §13.5).
    BRAIN_CALLS: 'memory.brain_calls.used',
    // EVERY LLM/embedding-backed operation charges this, weighted by cost
    // (see INFERENCE_UNITS). It is the one meter that covers model spend:
    // search, context assembly, predict, reflect, dedup, backfill, media
    // ingestion, behaviour discovery, estimators. Before it existed, all of
    // those but predict ran unmetered and uncapped.
    INFERENCE_UNITS: 'memory.inference_units.used',
} as const

export type MemoryMeter = (typeof MemoryMeter)[keyof typeof MemoryMeter]

/**
 * Lago plan codes for the five ThinkFleet Memory tiers. These must exist in
 * lago-api (see docs/memory-plan-spec.md for the full plan-by-plan spec the
 * user applies in lago-front).
 *
 * Pricing model: subjects are the headline ladder, predictions are the
 * value-meter (bundled + overage on Growth/Scale), events are a generous
 * fair-use cap that is never auto-charged.
 */
export const MemoryPlanCode = {
    FREE: 'memory-free',
    STARTER: 'memory-starter',
    GROWTH: 'memory-growth',
    PRO: 'memory-pro',
    ENTERPRISE: 'memory-enterprise',
} as const

export type MemoryPlanCode = (typeof MemoryPlanCode)[keyof typeof MemoryPlanCode]

/**
 * In-code defaults applied when Lago is disabled (on-prem / dev) OR returns no
 * entitlements for a platform. Chosen to match the Free tier so a deployment
 * without Lago wiring still enforces sane caps instead of going wide open.
 *
 * These are NOT the source of truth when Lago is live — Lago entitlements win.
 */
export const MEMORY_DEFAULT_LIMITS = {
    [MemoryFeature.SUBJECTS]: 1_000,
    [MemoryFeature.ACTIVE_TRIGGERS]: 3,
    [MemoryFeature.EVENTS_INGESTED]: 25_000,
    [MemoryFeature.PREDICTIONS]: 2_500,
    [MemoryFeature.AUDIT_RETENTION]: 30,
} as const

/**
 * Boolean features (verticals, deployment options) default to OFF when Lago is
 * unreachable or doesn't attach them. Customers must be on a tier that grants
 * them explicitly.
 *
 * SYNC is the exception, and the reason is worth being precise about, because
 * "default on" reads like a hole and is not one.
 *
 * `getEntitlements` returns `null` for exactly one situation: **nothing is
 * answering the billing question.** Either `LAGO_ENABLED` is false (on-prem, CE,
 * dev — there are no plans, so there is no plan to be off), or Lago is
 * unreachable. It does NOT return `null` for a customer with no subscription:
 * Lago answers a filtered subscription list for an unknown customer with `200
 * []`, which builds an EMPTY EntitlementSet — non-null, `has('memory.sync')`
 * false, refused. So the free tier is still enforced where billing is live,
 * which is the only place enforcement means anything.
 *
 * What defaulting ON buys is that a Lago blip does not 402 every syncing
 * customer at once. It costs nothing, because the failure it would prevent is
 * the wrong one: an outage is not evidence that someone stopped paying.
 *
 * Verticals stay opt-in for the opposite reason — there, a wrong `true` gives
 * away a capability we would otherwise have to sell twice.
 */
export const MEMORY_DEFAULT_BOOLEAN_FEATURES: ReadonlySet<MemoryFeature> = new Set([
    MemoryFeature.SYNC,
])
