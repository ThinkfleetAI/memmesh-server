# @activepieces/billing-client

Typed wrapper around our self-hosted [Lago](https://www.getlago.com/) billing
system. Used by the server to manage customers, subscriptions, entitlements,
usage events, and prepaid wallets.

> **GrowthOS note**: GrowthOS is a fork of this monorepo and inherits this
> package as-is. Everything in this README applies identically to both products.
> Plan codes / feature codes are namespaced by prefix (`aistack-*`, `growth-*`)
> so they coexist in the same Lago instance.

---

## Quick start

```ts
import { createBillingClient } from '@activepieces/billing-client'

const billing = createBillingClient({
    baseUrl: process.env.LAGO_BASE_URL!,   // https://billing-api.thinkfleet.ai
    apiKey:  process.env.LAGO_API_KEY!,    // from Lago Developers tab
})

// Idempotent customer creation
await billing.customers.upsert({
    external_id: platformId,
    name: platform.name,
    email: platform.ownerEmail,
    currency: 'USD',
})

// Subscribe
await billing.subscriptions.create({
    external_customer_id: platformId,
    external_id: `${platformId}-sub`,
    plan_code: 'aistack-starter',
})

// Entitlement check (replaces platformMustHaveFeatureEnabled)
const ents = await billing.entitlements.forSubscription(`${platformId}-sub`)
if (!ents.has('aistack.chatbots')) throw new ForbiddenError()
const flowLimit = ents.privilege('aistack.active_flows', 'limit')

// Usage event
await billing.events.report({
    transaction_id: callId,                // stable idempotency key
    external_subscription_id: `${platformId}-sub`,
    code: 'voice_minute_used',
    properties: { minutes: 4.2 },
})
```

---

## Lago state (managed outside this package)

These are configured in the Lago admin UI / via the setup scripts under `/tmp/`.
This package consumes them; it does not create them.

### Plans (11)

| Code | Product | Price | Trial |
|---|---|---|---|
| `aistack-starter` | AI Stack | $0/mo (default) | — |
| `aistack-business` | AI Stack | $100/mo | 7d |
| `aistack-business-yearly` | AI Stack | $1,100/yr | 7d |
| `aistack-business-pro` | AI Stack | $300/mo | 7d |
| `aistack-business-pro-yearly` | AI Stack | $3,300/yr | 7d |
| `aistack-enterprise` | AI Stack | Contact Us | — |
| `internal-app` | GrowthOS | $499/mo | 14d |
| `internal-app-yearly` | GrowthOS | $4,990/yr | 14d |
| `growth-print-shop` | GrowthOS | $799/mo | 14d |
| `growth-print-shop-yearly` | GrowthOS | $7,990/yr | 14d |
| `memory_pro` | Memory standalone | $9/mo | — |

Plans mirror rows in `flobyte_plan_definition`. When that table changes, re-run
the appropriate dump+sync script under `/tmp/lago-create-*-plans.py`.

### Features (59)

- **`aistack.*` (51)** — shared platform capabilities. Both AI Stack and GrowthOS
  plans attach these. Examples: `aistack.chatbots`, `aistack.analytics`,
  `aistack.active_flows` (quota), `aistack.ai_credits` (quota).
- **`growth.*` (8)** — GrowthOS-specific verticals: `growth.ai_receptionist`,
  `growth.reputation_autopilot`, `growth.customer_reactivation`,
  `growth.engagement`, `growth.commerce`, `growth.print_shop`,
  `growth.multi_location`, `growth.locations` (quota).

Boolean features have no privileges. Quota features have a `limit` or
`included_monthly` integer privilege.

### Billable metrics (9) + charges (38)

| Metric | Aggregation | Per-unit price |
|---|---|---|
| `ai_credit_used` | sum | $0.0015 |
| `web_search_used` | sum | $0.01 |
| `voice_minute_used` | sum | $0.08 |
| `sms_credit_used` | sum | $0.005 |
| `meeting_minute_used` | sum | $0.05 |
| `mcp_llm_credit_used` | sum | $0.0015 |
| `sandbox_hour_used` | sum | $0.10 |
| `phone_number_active` | max | $3.00/mo |
| `extra_active_flow` | max | $5.00/mo |

Charges are attached as `graduated` ranges per plan, with the free tier sized
to the plan's `included_monthly` / `limit` privilege. `aistack-starter` and
`aistack-enterprise` have **no metered charges** (hard caps / negotiated).

Source prices: [`packages/server/api/src/app/flobyte/billing/billing.config.ts`](../api/src/app/flobyte/billing/billing.config.ts)
(`FLOBYTE_PRICING` constant).

---

## API reference

### `billing.customers`

```ts
upsert(req)                       // create if absent, fetch if exists
create(req)                        // raw create
findByExternalId(externalId)       // → LagoCustomer | null
deleteByExternalId(externalId)     // destructive
portalUrl(externalId)              // → string (Lago hosted portal)
```

**`external_id`** is our `platformId`. Same value everywhere — never change it
once set.

### `billing.subscriptions`

```ts
create(req)                                       // create or change plan
findByExternalId(externalId)                       // → LagoSubscription | null
listByCustomer(externalCustomerId)                 // → LagoSubscription[]
terminate(externalId)                              // immediate cancel
upgradePlan(externalId, externalCustomerId, planCode)  // alias for create
```

**`external_id`** convention: `${platformId}-sub`. To switch plans, call
`create()` again with the same external_id — Lago performs an in-place plan
change.

### `billing.plans` (read-only)

```ts
findByCode(code)   // → LagoPlan | null
list()             // → LagoPlan[]
```

### `billing.entitlements`

```ts
listForPlan(planCode)                  // → Entitlement[]
listForSubscription(externalSubId)     // → Entitlement[]
forSubscription(externalSubId)         // → EntitlementSet (helper)
buildSet(entitlements)                 // build helper from pre-fetched list
```

`EntitlementSet` is the gating helper:

```ts
ents.has('aistack.chatbots')                     // boolean
ents.privilege('aistack.active_flows', 'limit')  // number | undefined | null
//   undefined → feature attached, no privilege set (= unlimited)
//   null      → feature NOT attached
```

**Performance**: cache `EntitlementSet` per-request. Don't call
`forSubscription` per-check — fetch once, run many `.has()` calls in memory.

### `billing.events`

```ts
report(event)               // single event
reportBatch(events)         // up to 100 per call
```

**Idempotency**: pass a stable `transaction_id`. Lago de-duplicates on this key,
so retries are safe.

### `billing.wallets`

```ts
create(req)                     // create prepaid wallet
findById(walletId)              // → LagoWallet | null
listByCustomer(externalId)      // → LagoWallet[]
topUp(req)                      // add credits (one-time)
terminate(walletId)             // destroy wallet
```

**Wallet design** for token top-ups (one wallet per metric type):

| Wallet name | `rate_amount` | Drains on metric |
|---|---|---|
| AI Credits | `"0.0015"` | `ai_credit_used` + `mcp_llm_credit_used` |
| Voice Minutes | `"0.08"` | `voice_minute_used` |
| SMS Credits | `"0.005"` | `sms_credit_used` |
| Web Searches | `"0.01"` | `web_search_used` |
| Meeting Minutes | `"0.05"` | `meeting_minute_used` |

Auto-recharge mirrors `aiCreditsAutoTopUpState`:

```ts
recurring_transaction_rules: [{
    trigger: 'threshold',
    threshold_credits: '1000',
    paid_credits: '10000',
    method: 'target',
}]
```

---

## Integration playbook (read order: steps 1-7 below)

These steps need to be done in the API layer to bring Lago online. Status as of
last edit:

| # | Step | Status |
|---|---|---|
| 1 | Build `billing-client` package (this) | ✅ Done |
| 2 | Configure Lago → Stripe payment connector | ✅ Done (configured via Lago UI: `sk_live_` + webhook secret + success URL) |
| 2b | `billing-client` defaults customer creation to wire through Stripe | ✅ Done |
| 3 | Wire new-platform signup → `customers.upsert` + `subscriptions.create` | ✅ Done (fail-soft bridge in `flobyte/billing/lago-billing-bridge.service.ts`, gated by `AP_LAGO_ENABLED`) |
| 4 | Backfill existing platforms into Lago | ⏳ Pending |
| 5 | Replace `platformMustHaveFeatureEnabled` with `ents.has(...)` | 🟡 **Observation phase done** — all 19 callsites pass Lago codes; divergence logged but legacy gate is still authoritative |
| 6 | Wire usage event firing | ✅ **9 of 9 metrics wired** — voice/sms/web_search/meeting/mcp_llm/sandbox via discrete `trackX()` events; ai_credit_used/phone_number_active/extra_active_flow via hourly `LAGO_USAGE_SNAPSHOT` job (`lago-usage-snapshot.service.ts`) |
| 7 | Pricing pages + Manage Subscription link → `customers.portalUrl()` | ⏳ Pending |

### Step 2: Lago → Stripe payment connector

Already done via Lago UI. To inspect:
```bash
kubectl exec -n lago lago-api-<pod> -- bundle exec rails runner \
  "p = PaymentProviders::StripeProvider.first; puts p.code, p.secret_key[0,8]"
```

**Gotcha**: Lago silently skips Stripe wiring on `customers.create` unless
you pass either `sync_with_provider: true` **or** `provider_customer_id`. See
[lago-api/app/services/customers/upsert_from_api_service.rb#L205-207](https://github.com/getlago/lago-api/blob/main/app/services/customers/upsert_from_api_service.rb).
This package's default sets `sync_with_provider: true` so app code doesn't
have to remember.

For backfilling existing customers with already-created Stripe IDs:
```ts
await billing.customers.create({
    external_id: platformId,
    name: ..., email: ...,
    billing_configuration: {
        payment_provider: 'stripe',
        provider_customer_id: existingStripeCustomerId,  // e.g. 'cus_ABC...'
    },
})
```

### Step 3: Signup wiring (done — fail-soft bridge)

Implemented as a separate bridge module so the integration is additive
(legacy flobyte billing code keeps running, Lago is a mirror). Bridge lives at
[`packages/server/api/src/app/flobyte/billing/lago-billing-bridge.service.ts`](../api/src/app/flobyte/billing/lago-billing-bridge.service.ts)
and is called from `createInitialPlan()` in `billing.service.ts` right after the
flobyte plan row is saved.

**Gated by environment variables:**
- `AP_LAGO_ENABLED=true` — turn the bridge on (default `false`, all bridge methods become no-ops)
- `AP_LAGO_API_URL=https://billing-api.thinkfleet.ai`
- `AP_LAGO_API_KEY=<lago_api_key>`

When `AP_LAGO_ENABLED=true`, every new platform gets:
1. A Lago customer with `external_id = platformId`, wired to our Stripe connector
   (linked to the same Stripe customer we just created — no duplicate)
2. A Lago subscription `${platformId}-sub` against the plan matching the flobyte
   `defaultPlanDef.name` (via `planNameToLagoCode()`)

**Fail-soft**: Lago downtime never blocks signup. Errors are logged and the
platform is created without Lago state — the backfill script (Step 4 / 7)
picks up unprovisioned platforms later.

**Plan name → Lago code mapping** (`lago-billing-bridge.service.ts`):
```
'Starter'      → 'aistack-starter'    (default fallback)
'Business'     → 'aistack-business'
'Business Pro' → 'aistack-business-pro'
'Enterprise'   → 'aistack-enterprise'
'the platform'    → 'internal-app'
'Print Shop'   → 'growth-print-shop'
```

**GrowthOS difference**: same code runs in GrowthOS fork — the mapping covers
both products. When a GrowthOS platform picks the "the platform" plan, it
correctly maps to `internal-app` in Lago.

**Bridge API** (callable from anywhere with a logger):
```ts
import { lagoBillingBridge } from './flobyte/billing/lago-billing-bridge.service'

await lagoBillingBridge(log).provisionPlatform({ ... })  // idempotent
await lagoBillingBridge(log).changePlan(platformId, 'Business')  // on upgrade
await lagoBillingBridge(log).reportUsage({                       // metered events
    platformId,
    metricCode: 'ai_credit_used',
    transactionId: stableKey,
    properties: { credits: 50 },
})
```

### Step 5: Entitlement gate refactor (observation phase done)

The single chokepoint `platformMustHaveFeatureEnabled` in
[`flobyte-authorization.ts`](../api/src/app/flobyte/flobyte-authorization.ts)
now accepts a second optional arg:

```ts
platformMustHaveFeatureEnabled(
    (p) => p.plan.chatbotsEnabled,         // legacy: still authoritative
    'aistack.chatbots',                    // lago: parallel observation
)
// or for OR-semantics:
platformMustHaveFeatureEnabled(
    (p) => p.plan.agentsEnabled || p.plan.chatbotsEnabled,
    ['aistack.agents', 'aistack.chatbots'],
)
```

When `AP_LAGO_ENABLED=true`, every gated request fires a fire-and-forget
`lagoEntitlementChecker.observe()` that compares legacy vs Lago and emits
a `lago_entitlement_divergence` log line when they disagree. The gate
decision is **still 100% legacy** during this phase — Lago is observation-only.

All 19 callsites now pass Lago codes. The checker module is at
[`lago-entitlement-checker.service.ts`](../api/src/app/flobyte/billing/lago-entitlement-checker.service.ts)
with a 60s in-memory cache (per-pod) to keep per-request overhead near zero.

**Rollout strategy** (next milestones):
1. Deploy → observe `lago_entitlement_divergence` logs for ~1 week
2. Drive divergence to 0 by syncing any feature mismatches in Lago
3. **Flip**: change `flobyte-authorization.ts` to gate on the Lago check first
   (legacy becomes the fallback). Bump the env to `AP_LAGO_AUTHORITATIVE=true`
   when we add that flag.
4. After 2 weeks at zero divergence, remove the legacy lambda.

### Step 6: Usage event firing (6 of 9 metrics wired)

| Metric | Status | Source |
|---|---|---|
| `voice_minute_used` | ✅ wired | `voice-minutes-credits.service.ts trackMinutes()` |
| `sms_credit_used` | ✅ wired | `sms-credits.service.ts trackSms()` |
| `web_search_used` | ✅ wired | `web-search-credits.service.ts trackSearch()` |
| `meeting_minute_used` | ✅ wired | `meeting-minutes-credits.service.ts trackMinutes()` |
| `mcp_llm_credit_used` | ✅ wired | `mcp-llm-credits.service.ts trackUsage()` |
| `sandbox_hour_used` | ✅ wired | `sandbox-hours.service.ts trackHours()` |
| `ai_credit_used` | ⏳ pending | needs OpenRouter polling delta job (AI credits are tracked upstream, not per-call) |
| `phone_number_active` | ⏳ pending | needs daily max-snapshot job from phone-number-provisioning |
| `extra_active_flow` | ⏳ pending | needs daily max-snapshot job from flow-service |

**Pattern used at each wired site:**

```ts
import { randomUUID } from 'crypto'
import { lagoBillingBridge } from './lago-billing-bridge.service'

async trackMinutes(platformId: string, minutes: number): Promise<void> {
    await floBytePlanRepo().increment({ platformId }, 'voiceMinutesUsedThisMonth', minutes)
    await lagoBillingBridge(log).reportUsage({
        platformId,
        metricCode: 'voice_minute_used',
        transactionId: randomUUID(),
        properties: { minutes },
    })
}
```

`reportUsage` is fail-soft — Lago downtime never throws. UUIDs are unique per
call, so Lago never sees duplicates (and tracking calls aren't retried, so
idempotency-by-stable-id isn't needed). For retried code paths upstream, swap
to a deterministic id like `${callId}-${attemptN}`.

### Step 7: Manage Subscription link

In the frontend Billing page, add a "Manage Subscription" button that calls:

```ts
GET /v1/billing/portal-url
→ { url: '...' }   // generated server-side via billing.customers.portalUrl()
```

Redirect user to that URL. Lago's hosted portal handles plan changes, payment
method updates, invoice history, wallet top-ups — no UI to build.

---

## Operations

### Re-mirroring plans after editing in Plan Management UI

If you edit a plan in `app.thinkfleet.ai/platform/plan-management`, the change
lands in `flobyte_plan_definition` but NOT in Lago. To resync:

```bash
# Dump live DB rows
kubectl exec -n flobyte psql-pod -- psql -h $DB_HOST -U postgres -d flobyte \
  -t -A -c "SELECT row_to_json(p) FROM flobyte_plan_definition p;" \
  > /tmp/flobyte-plans-full.json

# Replay to Lago (idempotent)
LAGO_API_KEY=... python3 /tmp/lago-create-aistack-plans.py
```

Same pattern for GrowthOS:
```bash
kubectl exec -n internal-app-qa psql-pod -- psql -h $DB_HOST -U postgres -d growth_os_qa \
  -t -A -c "..." > /tmp/growth-plans-full.json
LAGO_API_KEY=... python3 /tmp/lago-create-growth-plans.py
```

### Adding a new feature

1. POST `/api/v1/features` on Lago with code `aistack.X` or `growth.X`
2. Attach to relevant plans via POST `/api/v1/plans/:code/entitlements`
3. (If shipping to flobyte) add the matching boolean column on
   `flobyte_plan_definition` + wire into the platform plan UI
4. Update `BOOL_FIELDS` mapping in `/tmp/lago-create-*-plans.py` so future
   re-syncs include it

### Smoke test

```bash
LAGO_API_KEY=... LAGO_BASE_URL=https://billing-api.thinkfleet.ai \
  bun run packages/server/billing-client/src/smoke-test.ts
```

Exercises: plans, entitlements, customer upsert, subscription create, wallet
create + top-up, event report, and full cleanup. Should print "All smoke tests
passed."
