import { createBillingClient } from '@activepieces/billing-client'
import { AppSystemProp, securityAccess } from '@activepieces/server-shared'
import { isNil, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { lagoBillingBridge } from '../../../flobyte/billing/lago-billing-bridge.service'
import { system } from '../../../helper/system/system'
import {
    MemoryFeature,
    MemoryPlanCode,
    MemoryPrivilege,
} from './memory-entitlements'

/**
 * Public-facing memory billing surface — backs the billing.thinkfleet.ai
 * pricing page. No auth: the wire shape is what we'd happily show on the
 * marketing site, sourced from Lago plan + entitlement state.
 *
 * Cache TTL is short (60s) per process — Lago is the source of truth, and the
 * marketing site adds its own CDN-level revalidation on top.
 */

type PlanCardPrivilege = {
    code: string
    value: number | null   // null = unlimited (privilege absent on attached feature)
}

type PlanCard = {
    code: string
    name: string
    description: string | null
    amountCents: number
    amountCurrency: string
    interval: string
    trialPeriodDays: number | null
    features: Array<{
        code: string
        name: string
        privileges: PlanCardPrivilege[]
    }>
}

type PlansResponse = {
    plans: PlanCard[]
    fetchedAt: string
    source: 'lago' | 'fallback'
}

const TIER_ORDER: ReadonlyArray<string> = [
    MemoryPlanCode.FREE,
    MemoryPlanCode.STARTER,
    MemoryPlanCode.GROWTH,
    MemoryPlanCode.PRO,
    MemoryPlanCode.ENTERPRISE,
]

// Lago plan code → the FloByte plan NAME the lago-billing-bridge maps back to a
// code via planNameToLagoCode. The /subscribe route accepts a code and passes
// the name to changePlan.
const PLAN_CODE_TO_NAME: Record<string, string> = {
    [MemoryPlanCode.FREE]: 'Memory Free',
    [MemoryPlanCode.STARTER]: 'Memory Starter',
    [MemoryPlanCode.GROWTH]: 'Memory Growth',
    [MemoryPlanCode.PRO]: 'Memory Pro',
    [MemoryPlanCode.ENTERPRISE]: 'Memory Enterprise',
}

/**
 * Fallback served when Lago is disabled or unreachable. Mirrors the spec at
 * docs/memory-plan-spec.md so the marketing site still renders correctly on
 * day-zero installs and during Lago outages.
 */
const FALLBACK_PLANS: PlanCard[] = [
    {
        code: MemoryPlanCode.FREE,
        name: 'Memory Free',
        description: 'Free tier — kick the tires, integrate the SDK, prove the value.',
        amountCents: 0,
        amountCurrency: 'USD',
        interval: 'monthly',
        trialPeriodDays: null,
        features: [
            f(MemoryFeature.SUBJECTS, 'Subjects', [{ code: MemoryPrivilege.LIMIT, value: 1_000 }]),
            f(MemoryFeature.ACTIVE_TRIGGERS, 'Active triggers', [{ code: MemoryPrivilege.LIMIT, value: 3 }]),
            f(MemoryFeature.PREDICTIONS, 'Predictions / mo', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: 1_000 }]),
            f(MemoryFeature.EVENTS_INGESTED, 'Events ingested / mo (fair use)', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: 10_000 }]),
            f(MemoryFeature.AUDIT_RETENTION, 'Audit retention', [{ code: MemoryPrivilege.RETENTION_DAYS, value: 30 }]),
        ],
    },
    {
        code: MemoryPlanCode.STARTER,
        name: 'Memory Starter',
        description: 'For small teams putting memory into production.',
        amountCents: 1_900,
        amountCurrency: 'USD',
        interval: 'monthly',
        trialPeriodDays: 14,
        features: [
            f(MemoryFeature.SUBJECTS, 'Subjects', [{ code: MemoryPrivilege.LIMIT, value: 5_000 }]),
            f(MemoryFeature.ACTIVE_TRIGGERS, 'Active triggers', [{ code: MemoryPrivilege.LIMIT, value: 25 }]),
            f(MemoryFeature.PREDICTIONS, 'Predictions / mo', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: 5_000 }]),
            f(MemoryFeature.EVENTS_INGESTED, 'Events ingested / mo (fair use)', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: 50_000 }]),
            f(MemoryFeature.AUDIT_RETENTION, 'Audit retention', [{ code: MemoryPrivilege.RETENTION_DAYS, value: 90 }]),
        ],
    },
    {
        code: MemoryPlanCode.GROWTH,
        name: 'Memory Growth',
        description: 'Scaling teams — bigger memory, prediction overage, compliance tooling.',
        amountCents: 7_900,
        amountCurrency: 'USD',
        interval: 'monthly',
        trialPeriodDays: 14,
        features: [
            f(MemoryFeature.SUBJECTS, 'Subjects', [{ code: MemoryPrivilege.LIMIT, value: 25_000 }]),
            f(MemoryFeature.ACTIVE_TRIGGERS, 'Active triggers', [{ code: MemoryPrivilege.LIMIT, value: null }]),
            f(MemoryFeature.PREDICTIONS, 'Predictions / mo (then $2 / 1K)', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: 20_000 }]),
            f(MemoryFeature.EVENTS_INGESTED, 'Events ingested / mo (fair use)', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: 200_000 }]),
            f(MemoryFeature.AUDIT_RETENTION, 'Audit retention', [{ code: MemoryPrivilege.RETENTION_DAYS, value: 180 }]),
            f(MemoryFeature.COMPLIANCE, 'Compliance (DSR + audit export)', []),
        ],
    },
    {
        code: MemoryPlanCode.PRO,
        name: 'Memory Pro',
        description: 'Production-grade memory + one vertical estimator + SSO + VPC option.',
        amountCents: 24_900,
        amountCurrency: 'USD',
        interval: 'monthly',
        trialPeriodDays: 14,
        features: [
            f(MemoryFeature.SUBJECTS, 'Subjects', [{ code: MemoryPrivilege.LIMIT, value: 100_000 }]),
            f(MemoryFeature.ACTIVE_TRIGGERS, 'Active triggers', [{ code: MemoryPrivilege.LIMIT, value: null }]),
            f(MemoryFeature.PREDICTIONS, 'Predictions / mo (then $1.50 / 1K)', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: 50_000 }]),
            f(MemoryFeature.EVENTS_INGESTED, 'Events ingested / mo (fair use)', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: 500_000 }]),
            f(MemoryFeature.AUDIT_RETENTION, 'Audit retention', [{ code: MemoryPrivilege.RETENTION_DAYS, value: 365 }]),
            f(MemoryFeature.COMPLIANCE, 'Compliance (DSR + audit export)', []),
            f(MemoryFeature.SSO, 'SSO / SAML', []),
            f(MemoryFeature.VPC_DEPLOYMENT, 'VPC deployment', []),
            f(MemoryFeature.HEALTH_VERTICAL, 'Health vertical (or Finance)', []),
        ],
    },
    {
        code: MemoryPlanCode.ENTERPRISE,
        name: 'Memory Enterprise',
        description: 'Unlimited scale, all verticals, on-device, 7-year audit, custom SLA.',
        amountCents: 0,
        amountCurrency: 'USD',
        interval: 'monthly',
        trialPeriodDays: null,
        features: [
            f(MemoryFeature.SUBJECTS, 'Subjects', [{ code: MemoryPrivilege.LIMIT, value: null }]),
            f(MemoryFeature.ACTIVE_TRIGGERS, 'Active triggers', [{ code: MemoryPrivilege.LIMIT, value: null }]),
            f(MemoryFeature.PREDICTIONS, 'Predictions / mo', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: null }]),
            f(MemoryFeature.EVENTS_INGESTED, 'Events ingested / mo', [{ code: MemoryPrivilege.INCLUDED_MONTHLY, value: null }]),
            f(MemoryFeature.AUDIT_RETENTION, 'Audit retention', [{ code: MemoryPrivilege.RETENTION_DAYS, value: 2555 }]),
            f(MemoryFeature.COMPLIANCE, 'Compliance (DSR + audit export)', []),
            f(MemoryFeature.SSO, 'SSO / SAML', []),
            f(MemoryFeature.VPC_DEPLOYMENT, 'VPC deployment', []),
            f(MemoryFeature.ON_DEVICE, 'On-device deployment', []),
            f(MemoryFeature.HEALTH_VERTICAL, 'Health vertical', []),
            f(MemoryFeature.FINANCE_VERTICAL, 'Finance vertical', []),
        ],
    },
]

function f(code: string, name: string, privileges: PlanCardPrivilege[]) {
    return { code, name, privileges }
}

const PLANS_CACHE_TTL_MS = 60_000
let plansCache: { expiresAt: number, response: PlansResponse } | null = null

async function fetchPlansFromLago(): Promise<PlansResponse | null> {
    const enabled = (system.get(AppSystemProp.LAGO_ENABLED) ?? '').toLowerCase() === 'true'
    if (!enabled) return null
    const baseUrl = system.get(AppSystemProp.LAGO_API_URL)
    const apiKey = system.get(AppSystemProp.LAGO_API_KEY)
    if (isNil(baseUrl) || isNil(apiKey)) return null
    const client = createBillingClient({ baseUrl, apiKey })
    const results = await Promise.all(
        TIER_ORDER.map(async (code) => {
            const plan = await client.plans.findByCode(code)
            if (!plan) return null
            const entitlements = await client.entitlements.listForPlan(code)
            const card: PlanCard = {
                code: plan.code,
                name: plan.name,
                description: plan.description ?? null,
                amountCents: plan.amount_cents,
                amountCurrency: plan.amount_currency,
                interval: plan.interval,
                trialPeriodDays: plan.trial_period ?? null,
                features: entitlements.map((ent) => ({
                    code: ent.code,
                    name: ent.name,
                    privileges: ent.privileges.map((p) => ({
                        code: p.code,
                        value: privilegeToNumber(p.value),
                    })),
                })),
            }
            return card
        }),
    )
    const plans = results.filter((p): p is PlanCard => p !== null)
    if (plans.length === 0) return null
    return {
        plans,
        fetchedAt: new Date().toISOString(),
        source: 'lago',
    }
}

function privilegeToNumber(v: unknown): number | null {
    if (v === null || v === undefined) return null
    if (typeof v === 'number') return v
    if (typeof v === 'string') {
        const n = Number(v)
        return Number.isFinite(n) ? n : null
    }
    return null
}

export const memoryBillingController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/plans', PublicPlansRoute, async (req, reply) => {
        const now = Date.now()
        if (plansCache && plansCache.expiresAt > now) {
            reply.header('Cache-Control', 'public, max-age=60')
            return plansCache.response
        }
        let response: PlansResponse | null = null
        try {
            response = await fetchPlansFromLago()
        }
        catch (err) {
            req.log.warn({ err }, 'memory-billing: fetchPlansFromLago failed; serving fallback')
            response = null
        }
        if (!response) {
            response = {
                plans: FALLBACK_PLANS,
                fetchedAt: new Date().toISOString(),
                source: 'fallback',
            }
        }
        plansCache = { expiresAt: now + PLANS_CACHE_TTL_MS, response }
        reply.header('Cache-Control', 'public, max-age=60')
        return response
    })

    // Self-serve subscribe: the authenticated platform subscribes to a memory
    // plan. Creates/updates the Lago subscription (productKey='memory') and, for
    // paid plans, returns the Lago customer-portal URL where the user adds a
    // payment method (Stripe-backed). Free needs no payment.
    app.post('/subscribe', SubscribeRoute, async (req) => {
        const platformId = req.principal.platform.id
        const { planCode } = req.body
        const planName = PLAN_CODE_TO_NAME[planCode]
        if (isNil(planName)) {
            return { ok: false, portalUrl: null, error: 'unknown_plan' }
        }
        const bridge = lagoBillingBridge(req.log)
        const email = await bridge.resolveEmail(platformId)
        if (isNil(email)) {
            return { ok: false, portalUrl: null, error: 'no_billing_email' }
        }
        const changed = await bridge.changePlan({ email, productKey: 'memory', newPlanName: planName })
        if (!changed) {
            return { ok: false, portalUrl: null, error: 'subscription_failed' }
        }
        const portalUrl = planCode === MemoryPlanCode.FREE
            ? null
            : await bridge.getCustomerPortalUrlForPlatform(platformId)
        return { ok: true, portalUrl }
    })
}

const SubscribeRoute = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['memory-billing'],
        description: 'Subscribe the authenticated platform to a memory plan (creates/updates the Lago subscription) and return the Lago customer-portal URL for payment-method collection on paid plans.',
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        body: Type.Object({ planCode: Type.String() }),
        response: {
            200: Type.Object({
                ok: Type.Boolean(),
                portalUrl: Type.Union([Type.String(), Type.Null()]),
                error: Type.Optional(Type.String()),
            }),
        },
    },
}

const PublicPlansRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['memory-billing'],
        description: 'Public memory plans (Free / Starter / Growth / Pro / Enterprise) for the billing.thinkfleet.ai pricing page. Sourced from Lago; falls back to the spec at docs/memory-plan-spec.md.',
        response: {
            200: Type.Object({
                plans: Type.Array(Type.Object({
                    code: Type.String(),
                    name: Type.String(),
                    description: Type.Union([Type.String(), Type.Null()]),
                    amountCents: Type.Number(),
                    amountCurrency: Type.String(),
                    interval: Type.String(),
                    trialPeriodDays: Type.Union([Type.Number(), Type.Null()]),
                    features: Type.Array(Type.Object({
                        code: Type.String(),
                        name: Type.String(),
                        privileges: Type.Array(Type.Object({
                            code: Type.String(),
                            value: Type.Union([Type.Number(), Type.Null()]),
                        })),
                    })),
                })),
                fetchedAt: Type.String(),
                source: Type.Union([Type.Literal('lago'), Type.Literal('fallback')]),
            }),
        },
    },
}
