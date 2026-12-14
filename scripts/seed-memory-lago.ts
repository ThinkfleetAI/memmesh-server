/**
 * Seed the ThinkFleet Memory billing surface in Lago at billing.thinkfleet.ai.
 *
 * Two isolation models are supported:
 *   1. Billing Entity (legacy / shared org) — mirrors the EngageIt pattern: a
 *      dedicated `thinkfleet-memory` billing entity isolates Memory under the
 *      shared Lago organization. (default)
 *   2. Dedicated Organization (current) — MemMesh has its OWN Lago org
 *      (billing.thinkfleet.ai/memmesh), selected by its own API key. Pass
 *      `--no-billing-entity` to skip the redundant sub-org entity; plans,
 *      metrics and features are created directly at the org level.
 *
 * Idempotent — every create is preceded by a findByCode (or list-and-match)
 * check. Re-running this script after success is a no-op.
 *
 * Usage (dedicated MemMesh org — current):
 *   bun run scripts/seed-memory-lago.ts \
 *     --base-url=https://billing.thinkfleet.ai/api/v1 \
 *     --api-key=<MEMMESH_ORG_LAGO_API_KEY> \
 *     --no-billing-entity \
 *     [--dry-run]
 *
 * Usage (shared org via billing entity — legacy): drop --no-billing-entity.
 *
 * Or via env vars: LAGO_API_URL / LAGO_API_KEY / LAGO_DRY_RUN=1 /
 * LAGO_NO_BILLING_ENTITY=1
 *
 * What it creates (in order — dependencies matter):
 *   1. Billing Entity: thinkfleet-memory
 *   2. Billable Metrics:
 *        - memory.events_ingested.used
 *        - memory.predictions.used
 *   3. Plans (scoped to the billing entity), monthly + yearly variants.
 *      Tier ladder mirrors mem0.ai/pricing (price points + projects/support):
 *        - memory-free         (Free)
 *        - memory-starter      ($19/mo)
 *        - memory-growth       ($79/mo, prediction overage $2/1K)
 *        - memory-pro          ($249/mo, prediction overage $1.50/1K)
 *        - memory-enterprise   (custom)
 *      Verticals are higher-tier entitlements only (Pro = health, Enterprise
 *      = health + finance) — no standalone vertical add-on plans.
 *   4. Entitlement features attached to each plan:
 *        memory.subjects, memory.projects, memory.active_triggers, memory.events_ingested,
 *        memory.predictions, memory.health_vertical, memory.finance_vertical,
 *        memory.compliance, memory.sso, memory.on_device, memory.vpc_deployment,
 *        memory.audit_retention
 *   5. Privileges on those features (limit / included_monthly / retention_days)
 *   6. Prediction overage charges (package model) on Growth + Scale. Events
 *      carry NO overage charge on any tier — they are a fair-use cap.
 *
 * For verbatim privilege values, see docs/memory-plan-spec.md.
 *
 * SAFETY:
 *   - --dry-run prints every API call without making it. Use this first.
 *   - The script will refuse to overwrite a plan that has non-empty
 *     entitlements unless --force is passed (so you don't clobber manual
 *     edits made in the Lago admin UI).
 */

type Args = {
    baseUrl: string
    apiKey: string
    dryRun: boolean
    force: boolean
    /**
     * Org mode: skip creating the `thinkfleet-memory` billing entity. Use this
     * when seeding a DEDICATED MemMesh Lago organization (e.g.
     * billing.thinkfleet.ai/memmesh, selected by its own API key) — the whole
     * org is MemMesh, so a sub-org billing entity is redundant. Plans, metrics
     * and features are org-level regardless.
     */
    noBillingEntity: boolean
}

const BILLING_ENTITY_CODE = 'thinkfleet-memory'
const BILLING_ENTITY_NAME = 'MemMesh'

const METRICS = [
    {
        code: 'memory.events_ingested.used',
        name: 'Memory events ingested',
        aggregation_type: 'sum_agg',
        field_name: 'amount',
    },
    {
        code: 'memory.predictions.used',
        name: 'Memory predictions',
        aggregation_type: 'sum_agg',
        field_name: 'amount',
    },
    {
        // Model spend. EVERY LLM/embedding path charges this, weighted by cost
        // (shared/marketplace/inference-units.ts). Before it existed, only
        // predictions were metered — search, context assembly (incl. 500-subject
        // batches), reflect, dedup, embedding backfill, media ingestion and the
        // estimators all ran unmetered and uncapped.
        code: 'memory.inference_units.used',
        name: 'Inference units (model spend)',
        aggregation_type: 'sum_agg',
        field_name: 'amount',
    },
    {
        code: 'memory.mesh_router_calls.used',
        name: 'Mesh Router calls',
        aggregation_type: 'sum_agg',
        field_name: 'amount',
    },
    {
        // ⚠️ DO NOT add an overage `charge` for this meter without reading below.
        //
        // Two billing rails exist, on purpose (see docs/mesh-router-runbook.md §13.5):
        //
        //   Lago   → the MemMesh SaaS subscription. Tenant pays US for their plan.
        //   Stripe → the marketplace. Buyer pays a SELLER (via us) for a brain.
        //            Brain checkout, brain subscriptions, and the monthly metered
        //            usage invoice all go DIRECT to Stripe (buyer-billing.service),
        //            because a seller sets a per-brain price that this meter cannot
        //            express — it has no `grouped_by: ['brain_id']` and no per-brain
        //            rate.
        //
        // So this meter exists ONLY to enforce plan bundles (`included_monthly` via
        // assertWithinMeterLimit) and for telemetry. It must NOT also charge for the
        // call: buyers are already invoiced for marketplace usage on the Stripe rail,
        // and adding an overage charge here would bill them TWICE for the same call.
        //
        // If you ever want a single consolidated invoice, the fix is to move
        // marketplace billing INTO Lago (needs grouped_by brain_id + a per-brain
        // price), not to bolt a charge onto this meter.
        code: 'memory.brain_calls.used',
        name: 'Brain consumption calls',
        aggregation_type: 'sum_agg',
        field_name: 'amount',
    },
] as const

// Feature catalog — created at the org level once. Each feature declares the
// privilege CATALOG it can carry (e.g. `limit` is integer-typed). Plans then
// fill in concrete privilege VALUES per feature when they're attached.
//
// Fork-confirmed shape: POST /api/v1/features with
//   { feature: { code, name, privileges: [{ code, name, value_type }] } }
type FeatureDef = {
    code: string
    name: string
    privileges: Array<{ code: string, name: string, value_type: 'integer' | 'string' | 'boolean' }>
}

const FEATURES: FeatureDef[] = [
    {
        code: 'memory.subjects', name: 'Memory subjects',
        privileges: [{ code: 'limit', name: 'Subject limit', value_type: 'integer' }],
    },
    {
        code: 'memory.active_triggers', name: 'Active triggers',
        privileges: [{ code: 'limit', name: 'Active trigger limit', value_type: 'integer' }],
    },
    {
        code: 'memory.projects', name: 'Projects',
        privileges: [{ code: 'limit', name: 'Project limit', value_type: 'integer' }],
    },
    {
        code: 'memory.events_ingested', name: 'Events ingested per month',
        privileges: [{ code: 'included_monthly', name: 'Included monthly events', value_type: 'integer' }],
    },
    {
        code: 'memory.predictions', name: 'Predictions per month',
        privileges: [{ code: 'included_monthly', name: 'Included monthly predictions', value_type: 'integer' }],
    },
    {
        // The COGS meter. This is what actually bounds what a tier can cost us.
        code: 'memory.inference_units', name: 'Inference units per month (model spend)',
        privileges: [{ code: 'included_monthly', name: 'Included monthly inference units', value_type: 'integer' }],
    },
    {
        // The hosted Router is METERED, not gated — it is on every tier including
        // Free. It never was a cost control: a free user's real COGS is bounded by
        // subjects / events_ingested / predictions, enforced on the WRITE path
        // regardless of transport, and they could burn the same resources for free
        // over local stdio anyway. Gating it only taxed the activation moment.
        //
        // We monetise the road, not the door: `included_monthly` is the ceiling,
        // and heavy users upgrade on VOLUME. Plans sell capacity, not access.
        //
        // It also does NOT govern the marketplace. Minting a MeshKey, and consuming
        // a brain you BOUGHT, are governed by the buyer's terms with the SELLER —
        // never by which MemMesh plan the buyer happens to be on.
        code: 'memory.mesh_router', name: 'Hosted Mesh Router (your own memory over remote MCP)',
        privileges: [{ code: 'included_monthly', name: 'Included monthly hosted Router calls', value_type: 'integer' }],
    },
    {
        // A FAIR-USE cap on FREE brains, where nobody pays and the seller eats the
        // inference. It is NOT enforced against a PAID brain: there the buyer has
        // agreed per-call terms with the seller, and throttling them by their own
        // MemMesh plan would block a paid-up customer and cap a transaction we
        // take a cut of. Enforced in mcp-service.buildBrainServer.
        code: 'memory.brain_calls', name: 'Brain consumption calls per month (free brains)',
        privileges: [{ code: 'included_monthly', name: 'Included monthly free-brain calls', value_type: 'integer' }],
    },
    {
        // The scope gate, and the thing a paid plan actually sells: free is one
        // machine, paid is many. Enforced server-side at POST /push and
        // POST /bind (memory-sync-controller.ts) and client-side by the
        // engine's `Feature::Sync`.
        //
        // It shipped in #401 as a server-side check with NO Lago feature behind
        // it, so `entitlements.has('memory.sync')` was false for every real
        // customer and the gate refused everyone it was consulted about. It is
        // NOT attached to memory-free, on purpose — that is the whole gate.
        code: 'memory.sync', name: 'Sync memories across machines',
        privileges: [],
    },
    {
        code: 'memory.tuning', name: 'System fine-tuning (retrieval weights + engine defaults)',
        privileges: [],
    },
    {
        code: 'memory.health_vertical', name: 'Health vertical estimator',
        privileges: [],
    },
    {
        code: 'memory.finance_vertical', name: 'Finance vertical estimator',
        privileges: [],
    },
    {
        code: 'memory.compliance', name: 'Compliance tooling (DSR + audit export)',
        privileges: [],
    },
    {
        code: 'memory.sso', name: 'SSO / SAML',
        privileges: [],
    },
    {
        code: 'memory.on_device', name: 'On-device deployment',
        privileges: [],
    },
    {
        code: 'memory.vpc_deployment', name: 'VPC deployment',
        privileges: [],
    },
    {
        code: 'memory.audit_retention', name: 'Audit log retention',
        privileges: [{ code: 'retention_days', name: 'Retention days', value_type: 'integer' }],
    },
]

/**
 * First-party brains (runbook §13, Phase 1 — "be the first seller").
 *
 * Each published brain that is priced METERED needs a matching Lago feature so
 * a buyer can be entitled to it: the Router checks `memory.brain.<externalId>`
 * before serving a tools/call (brainService.resolveForConsumption). Free brains
 * need no feature — a MeshKey alone reaches them.
 *
 * These are seeded UNATTACHED to any plan on purpose: access to a paid brain is
 * bought per brain (attach the feature to the buyer's subscription), not bundled
 * into a tier. The `memory.brain_calls` meter — which every plan does carry —
 * is what bills the usage once they're in.
 *
 * Keep this list in step with the brains actually registered via
 * POST /v1/projects/:id/brains. The externalId here MUST equal the brain's.
 */
const FIRST_PARTY_METERED_BRAINS: { externalId: string, name: string }[] = [
    { externalId: 'sec-edgar-financials', name: 'SEC EDGAR Company Financials' },
]

for (const brain of FIRST_PARTY_METERED_BRAINS) {
    FEATURES.push({
        code: `memory.brain.${brain.externalId}`,
        name: `Brain access — ${brain.name}`,
        privileges: [],
    })
}

/**
 * Bulk entitlements shape (fork-confirmed):
 *   POST /api/v1/plans/<plan_code>/entitlements
 *   { entitlements: { feature_code: { privilege_code: value, ... }, ... } }
 *
 * - Empty hash for a feature_code → feature attached, no privilege values
 *   (boolean feature, "unlimited" stock/flow features).
 * - Privilege values are JSON primitives; Lago casts per declared value_type.
 *
 * Note: `partial: false` mode (which is what POST/create uses) DELETES any
 * existing entitlement on the plan whose feature_code isn't in this hash.
 * So one POST replaces the full entitlement set for the plan — idempotent.
 */
// Package-model overage charge on a billable metric. `free_units` mirrors the
// plan's `included_monthly` so the bundled allowance isn't double-charged.
type ChargeSpec = {
    billable_metric_code: string
    charge_model: 'package'
    properties: { amount: string, free_units: number, package_size: number }
}

type PlanSpec = {
    code: string
    name: string
    description: string
    amount_cents: number
    interval: 'monthly' | 'yearly'
    trial_period?: number
    entitlements: Record<string, Record<string, number>>
    charges?: ChargeSpec[]
}

// Prediction overage charges (package model). Events carry NO charge anywhere —
// they are a fair-use cap that hard-stops with an upgrade prompt, never a bill.
const predictionOverage = (amountPerThousand: string, includedMonthly: number): ChargeSpec => ({
    billable_metric_code: 'memory.predictions.used',
    charge_model: 'package',
    properties: { amount: amountPerThousand, free_units: includedMonthly, package_size: 1_000 },
})

const PLANS: PlanSpec[] = [
    {
        code: 'memory-free',
        name: 'Memory Free',
        description: 'Free tier — integrate the SDK, prove the value.',
        amount_cents: 0,
        interval: 'monthly',
        entitlements: {
            'memory.subjects': { limit: 1_000 },
            'memory.projects': { limit: 1 },
            'memory.active_triggers': { limit: 3 },
            'memory.predictions': { included_monthly: 1_000 },
            'memory.events_ingested': { included_monthly: 10_000 },     // fair-use cap, no overage
            'memory.audit_retention': { retention_days: 30 },
            // Open to Free — metered, not gated. See the memory.mesh_router note above.
            'memory.mesh_router': { included_monthly: 10_000 },
            'memory.brain_calls': { included_monthly: 1_000 },   // fair-use, FREE brains only
            'memory.inference_units': { included_monthly: 25_000 },   // ⚠️ CALIBRATE against real COGS
        },
    },
    {
        code: 'memory-starter',
        name: 'Memory Starter',
        description: 'For solo builders putting memory into production.',
        amount_cents: 1_900,
        interval: 'monthly',
        trial_period: 14,
        entitlements: {
            'memory.subjects': { limit: 5_000 },
            'memory.projects': { limit: 1 },
            'memory.active_triggers': { limit: 25 },
            'memory.predictions': { included_monthly: 5_000 },
            'memory.events_ingested': { included_monthly: 50_000 },     // fair-use cap, no overage
            'memory.audit_retention': { retention_days: 90 },
            'memory.sync': {},
            'memory.mesh_router': { included_monthly: 100_000 },
            'memory.inference_units': { included_monthly: 250_000 },
            'memory.brain_calls': { included_monthly: 10_000 },
        },
    },
    {
        code: 'memory-growth',
        name: 'Memory Growth',
        description: 'Scaling teams — more projects, prediction overage, compliance tooling.',
        amount_cents: 7_900,
        interval: 'monthly',
        trial_period: 14,
        entitlements: {
            'memory.subjects': { limit: 25_000 },
            'memory.projects': { limit: 3 },
            'memory.active_triggers': {},                               // unlimited
            'memory.predictions': { included_monthly: 20_000 },
            'memory.events_ingested': { included_monthly: 200_000 },    // fair-use cap, no overage
            'memory.audit_retention': { retention_days: 180 },
            'memory.sync': {},
            'memory.compliance': {},
            'memory.mesh_router': { included_monthly: 1_000_000 },
            'memory.inference_units': { included_monthly: 2_500_000 },
            'memory.brain_calls': { included_monthly: 100_000 },
            'memory.tuning': {},
        },
        charges: [predictionOverage('0.002', 20_000)],                  // $2 / 1,000 predictions
    },
    {
        code: 'memory-pro',
        name: 'Memory Pro',
        description: 'Production-grade memory — unlimited projects, one vertical estimator, SSO + VPC.',
        amount_cents: 24_900,
        interval: 'monthly',
        trial_period: 14,
        entitlements: {
            'memory.subjects': { limit: 100_000 },
            'memory.projects': {},                                      // unlimited
            'memory.active_triggers': {},                               // unlimited
            'memory.predictions': { included_monthly: 50_000 },
            'memory.events_ingested': { included_monthly: 500_000 },    // fair-use cap, no overage
            'memory.audit_retention': { retention_days: 365 },
            'memory.sync': {},
            'memory.compliance': {},
            'memory.sso': {},
            'memory.vpc_deployment': {},
            'memory.mesh_router': { included_monthly: 5_000_000 },
            'memory.inference_units': { included_monthly: 15_000_000 },
            'memory.brain_calls': { included_monthly: 500_000 },
            'memory.tuning': {},
            // Default to health; CSM swaps to finance via the per-account plan variant.
            'memory.health_vertical': {},
        },
        charges: [predictionOverage('0.0015', 50_000)],                 // $1.50 / 1,000 predictions
    },
    {
        code: 'memory-enterprise',
        name: 'Memory Enterprise',
        description: 'Unlimited scale, all verticals, on-device, 7-year audit, custom SLA.',
        amount_cents: 0, // Negotiated per-account; CSM creates derived plans inheriting this code.
        interval: 'monthly',
        entitlements: {
            'memory.subjects': {},                            // unlimited
            'memory.projects': {},                            // unlimited
            'memory.active_triggers': {},                     // unlimited
            'memory.predictions': {},                         // unlimited
            'memory.events_ingested': {},                     // unlimited
            'memory.audit_retention': { retention_days: 2555 },
            'memory.sync': {},
            'memory.compliance': {},
            'memory.sso': {},
            'memory.vpc_deployment': {},
            'memory.on_device': {},
            'memory.mesh_router': {},
            'memory.inference_units': {},          // unlimited
            'memory.brain_calls': {},
            'memory.tuning': {},
            'memory.health_vertical': {},
            'memory.finance_vertical': {},
        },
    },
    // Verticals are a higher-tier feature only — they ship as entitlements on
    // Scale (health) and Enterprise (health + finance), NOT as standalone
    // add-ons any tier could buy. (Removed the $499/mo vertical add-on plans.)
]

/**
 * Yearly variants — 10× the monthly amount (2 months free), same entitlements
 * and charges. Generated for every paid plan (skip $0 plans: free + the
 * negotiated enterprise base). Predication-overage `free_units` stay monthly —
 * Lago resets metered allowances per billing period regardless of interval.
 */
const YEARLY_PLANS: PlanSpec[] = PLANS
    .filter((p) => p.amount_cents > 0)
    .map((p) => ({
        ...p,
        code: `${p.code}-yearly`,
        name: `${p.name} (Annual)`,
        amount_cents: p.amount_cents * 10,
        interval: 'yearly' as const,
    }))

const ALL_PLANS: PlanSpec[] = [...PLANS, ...YEARLY_PLANS]

function parseArgs(): Args {
    const args: Partial<Args> = {
        baseUrl: process.env.LAGO_API_URL ?? '',
        apiKey: process.env.LAGO_API_KEY ?? '',
        dryRun: process.env.LAGO_DRY_RUN === '1',
        force: false,
        noBillingEntity: process.env.LAGO_NO_BILLING_ENTITY === '1',
    }
    for (const arg of process.argv.slice(2)) {
        if (arg.startsWith('--base-url=')) args.baseUrl = arg.slice('--base-url='.length)
        else if (arg.startsWith('--api-key=')) args.apiKey = arg.slice('--api-key='.length)
        else if (arg === '--dry-run') args.dryRun = true
        else if (arg === '--force') args.force = true
        else if (arg === '--no-billing-entity') args.noBillingEntity = true
    }
    if (!args.baseUrl) throw new Error('Missing --base-url or LAGO_API_URL')
    if (!args.apiKey) throw new Error('Missing --api-key or LAGO_API_KEY')
    return args as Args
}

async function lagoFetch(args: Args, method: string, path: string, body?: unknown): Promise<unknown> {
    const url = `${args.baseUrl.replace(/\/$/, '')}${path}`
    if (args.dryRun) {
        // eslint-disable-next-line no-console
        console.log(`[dry-run] ${method} ${url}`)
        if (body) console.log('  body:', JSON.stringify(body, null, 2))
        return null
    }
    const res = await fetch(url, {
        method,
        headers: {
            'Authorization': `Bearer ${args.apiKey}`,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
    })
    // 404 means "doesn't exist" only for existence-check GETs. For writes a 404
    // is a real failure (e.g. a referenced billable_metric_id not found) and
    // MUST surface — otherwise a rejected POST looks like success.
    if (res.status === 404 && method === 'GET') return null
    if (!res.ok) {
        const text = await res.text().catch(() => '<no body>')
        throw new Error(`Lago ${method} ${path} failed: ${res.status} ${text}`)
    }
    if (res.status === 204) return null
    return res.json()
}

// Charges reference a billable metric by its Lago UUID (`billable_metric_id`),
// NOT its code — passing a code yields 404 billable_metric_not_found. Resolve
// code → id once and cache. In dry-run we can't fetch, so emit a placeholder.
const metricIdCache = new Map<string, string>()
async function resolveMetricId(args: Args, code: string): Promise<string> {
    if (args.dryRun) return `<dry-run-id:${code}>`
    if (metricIdCache.has(code)) return metricIdCache.get(code) as string
    const res = await lagoFetch(args, 'GET', `/billable_metrics/${code}`) as
        { billable_metric?: { lago_id?: string } } | null
    const id = res?.billable_metric?.lago_id
    if (!id) throw new Error(`billable metric '${code}' not found — metrics must be created before plans`)
    metricIdCache.set(code, id)
    return id
}

async function ensureBillingEntity(args: Args): Promise<void> {
    const existing = await lagoFetch(args, 'GET', `/billing_entities/${BILLING_ENTITY_CODE}`)
    if (existing && !args.dryRun) {
        console.log(`✓ billing entity '${BILLING_ENTITY_CODE}' already exists`)
        return
    }
    console.log(`+ creating billing entity '${BILLING_ENTITY_CODE}'`)
    await lagoFetch(args, 'POST', '/billing_entities', {
        billing_entity: {
            code: BILLING_ENTITY_CODE,
            name: BILLING_ENTITY_NAME,
            // Add legal_name, address, etc. here if your Lago org requires them.
        },
    })
}

async function ensureMetric(args: Args, m: typeof METRICS[number]): Promise<void> {
    const existing = await lagoFetch(args, 'GET', `/billable_metrics/${m.code}`)
    if (existing && !args.dryRun) {
        console.log(`✓ billable metric '${m.code}' already exists`)
        return
    }
    console.log(`+ creating billable metric '${m.code}'`)
    await lagoFetch(args, 'POST', '/billable_metrics', {
        billable_metric: {
            code: m.code,
            name: m.name,
            aggregation_type: m.aggregation_type,
            field_name: m.field_name,
        },
    })
}

async function ensureFeature(args: Args, f: FeatureDef): Promise<void> {
    const existing = await lagoFetch(args, 'GET', `/features/${f.code}`)
    if (existing && !args.dryRun) {
        console.log(`✓ feature '${f.code}' already exists`)
        return
    }
    console.log(`+ creating feature '${f.code}'`)
    await lagoFetch(args, 'POST', '/features', {
        feature: {
            code: f.code,
            name: f.name,
            privileges: f.privileges,
        },
    })
}

async function ensurePlan(args: Args, plan: PlanSpec): Promise<void> {
    const existing = await lagoFetch(args, 'GET', `/plans/${plan.code}`) as
        { plan?: { entitlements?: unknown[] } } | null
    const hasEntitlements = !!(existing?.plan?.entitlements && existing.plan.entitlements.length > 0)
    if (existing && hasEntitlements && !args.force) {
        console.log(`✓ plan '${plan.code}' exists with entitlements; skipping (use --force to overwrite)`)
        return
    }
    // Plans live at the organization level — they do NOT carry a billing
    // entity link. Customer isolation by billing entity happens at customer
    // create time (billing_entity_code on the customer body); the same plans
    // are then visible to customers in any entity.
    // Usage-based overage charges (prediction overage on Growth/Scale).
    // pay_in_advance: false → billed in arrears on the period's metered usage
    // above free_units. Events deliberately have no charge. Each charge must
    // carry the metric's Lago UUID, resolved from its code.
    const charges = await Promise.all((plan.charges ?? []).map(async (c) => ({
        billable_metric_id: await resolveMetricId(args, c.billable_metric_code),
        charge_model: c.charge_model,
        pay_in_advance: false,
        properties: c.properties,
    })))
    const body = {
        plan: {
            code: plan.code,
            name: plan.name,
            description: plan.description,
            interval: plan.interval,
            amount_cents: plan.amount_cents,
            amount_currency: 'USD',
            trial_period: plan.trial_period ?? 0,
            pay_in_advance: true,
            charges,
        },
    }
    if (existing) {
        console.log(`~ updating plan '${plan.code}'`)
        await lagoFetch(args, 'PUT', `/plans/${plan.code}`, body)
    } else {
        console.log(`+ creating plan '${plan.code}'`)
        await lagoFetch(args, 'POST', '/plans', body)
    }

    // Bulk entitlement set — one POST replaces the full entitlement set on the
    // plan. Body shape is { entitlements: { feature_code: { priv_code: value, ... }, ... } }
    // per the fork's app/services/entitlement/plan_entitlements_update_service.rb.
    console.log(`  → setting ${Object.keys(plan.entitlements).length} entitlements on '${plan.code}'`)
    await lagoFetch(args, 'POST', `/plans/${plan.code}/entitlements`, {
        entitlements: plan.entitlements,
    })
}

async function main(): Promise<void> {
    const args = parseArgs()
    console.log(`Seeding ThinkFleet Memory plans in Lago at ${args.baseUrl}`)
    console.log(`  billing entity: ${args.noBillingEntity ? '(skipped — dedicated MemMesh org)' : BILLING_ENTITY_CODE}`)
    console.log(`  dry-run: ${args.dryRun}`)
    console.log(`  force: ${args.force}`)
    console.log()

    if (args.noBillingEntity) {
        console.log('▸ Step 1: Billing Entity — skipped (--no-billing-entity; org IS MemMesh)')
    } else {
        console.log('▸ Step 1: Billing Entity')
        await ensureBillingEntity(args)
    }

    console.log('\n▸ Step 2: Billable Metrics')
    for (const m of METRICS) await ensureMetric(args, m)

    console.log('\n▸ Step 3: Features')
    for (const f of FEATURES) await ensureFeature(args, f)

    console.log('\n▸ Step 4: Plans + Entitlements')
    for (const plan of ALL_PLANS) await ensurePlan(args, plan)

    console.log('\n✓ done')
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
