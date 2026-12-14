import { BillingClient, createBillingClient } from '@activepieces/billing-client'
import { AppSystemProp, WorkerSystemProp } from '@activepieces/server-shared'
import { isNil, UserWithMetaInformation } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { platformService } from '../../platform/platform.service'
import { userService } from '../../user/user-service'
import { system } from '../../helper/system/system'

/**
 * Bridge between the legacy FloByte billing layer and Lago.
 *
 * Identity model (locked in 2026-05-22):
 *   - Lago customer external_id = owner email (normalized lowercase)
 *   - Lago subscription external_id = `${email}-${productKey}`
 *   - `productKey` is the product the *running deployment* represents,
 *     sourced from `AP_PRODUCT_KEY` env var (default `aistack`).
 *
 * Account-level model: a single email is one Lago customer, even when
 * the email owns multiple platforms within the same product (those
 * platforms share the same subscription's quota). Cross-product
 * entitlements union by querying all of an email's active subscriptions.
 *
 * Gated by `AP_LAGO_ENABLED=true`. Without the flag, all methods are no-ops,
 * which is the on-prem / enterprise mode.
 */

export type EcosystemIdentity = {
    email: string
    productKey: string
}

/**
 * Standard wallets every customer gets — one per metered resource type.
 * Each wallet stores prepaid credits at a rate that matches the per-unit
 * cost in `FLOBYTE_PRICING`. When usage events fire, Lago charges drain
 * the wallet first; only the overage hits Stripe.
 *
 * Add new entries here to introduce new top-uppable resources.
 */
export const STANDARD_WALLETS = [
    { name: 'AI Credits',      rateAmount: '0.0015', metric: 'ai_credit_used' },
    { name: 'Voice Minutes',   rateAmount: '0.08',   metric: 'voice_minute_used' },
    { name: 'SMS Credits',     rateAmount: '0.005',  metric: 'sms_credit_used' },
    { name: 'Web Searches',    rateAmount: '0.01',   metric: 'web_search_used' },
    { name: 'Meeting Minutes', rateAmount: '0.05',   metric: 'meeting_minute_used' },
] as const

export type WalletName = (typeof STANDARD_WALLETS)[number]['name']

let cachedClient: BillingClient | null | undefined
const platformEmailCache = new Map<string, { expiresAt: number, email: string }>()
const PLATFORM_EMAIL_CACHE_TTL_MS = 300_000  // 5 minutes

function getClient(log: FastifyBaseLogger): BillingClient | null {
    if (cachedClient !== undefined) return cachedClient
    const enabled = (system.get(AppSystemProp.LAGO_ENABLED) ?? '').toLowerCase() === 'true'
    if (!enabled) {
        cachedClient = null
        return null
    }
    const baseUrl = system.get(AppSystemProp.LAGO_API_URL)
    const apiKey = system.get(AppSystemProp.LAGO_API_KEY)
    if (isNil(baseUrl) || isNil(apiKey)) {
        log.warn('LAGO_ENABLED=true but LAGO_API_URL / LAGO_API_KEY missing; disabling Lago bridge')
        cachedClient = null
        return null
    }
    cachedClient = createBillingClient({ baseUrl, apiKey })
    log.info({ baseUrl }, 'Lago billing bridge enabled')
    return cachedClient
}

/** Read this deployment's product key from env. Defaults to `aistack`. */
export function currentProductKey(): string {
    return (system.get(AppSystemProp.PRODUCT_KEY) ?? 'aistack').toLowerCase().trim()
}

function normalizeEmail(email: string): string {
    return email.toLowerCase().trim()
}

/**
 * Lago customer external_id for an email-keyed (NON-memory) product.
 *
 * Memory is NOT email-keyed: MemMesh runs against its OWN dedicated Lago
 * organization, so the customer external_id IS the platform's 21-char
 * `platformId` — deterministic, no email lookup, no mapping table (see
 * `memoryCustomerExternalId` / `resolveLagoCustomer`). This helper is for the
 * other products (aistack/growth/engageit) that share one Lago org keyed by
 * owner email.
 *
 * `productKey` defaults to the running deployment's product, which is what
 * every existing email-based call site wants, so they need no change.
 */
export function customerExternalId(email: string, _productKey: string = currentProductKey()): string {
    return normalizeEmail(email)
}

export function subscriptionExternalId(email: string, productKey: string): string {
    return `${normalizeEmail(email)}-${productKey}`
}

/**
 * Memory billing identity — MemMesh has its OWN dedicated Lago org, selected by
 * the API key, so identity is derived purely from the platform:
 *   - customer external_id     = `platformId` (21-char, deterministic)
 *   - subscription external_id = `${platformId}-memory` (stable, unique)
 * No email lookup, no mapping table, no billing-entity scoping (the whole org
 * is memory).
 */
export function memoryCustomerExternalId(platformId: string): string {
    return platformId
}

export function memorySubscriptionExternalId(platformId: string): string {
    return `${platformId}-memory`
}

/**
 * Lago Billing Entity codes — Lago's sub-organization concept that isolates
 * customers/subscriptions/invoices/taxes per brand under one Lago org. Mirror
 * the EngageIt pattern: each product has its own billing entity, plans are
 * scoped to it, customers are provisioned into it.
 *
 * Memory is intentionally absent: MemMesh is a DEDICATED Lago org, so org-level
 * isolation replaces billing-entity scoping for the memory product.
 */
export const LagoBillingEntity = {
    ENGAGEIT: 'engageit',
} as const
export type LagoBillingEntity = (typeof LagoBillingEntity)[keyof typeof LagoBillingEntity]

/**
 * Map a productKey to the Lago billing entity it lives under. New products
 * register here. Unknown product → undefined → default entity. Memory has no
 * billing entity (dedicated org).
 */
export function productKeyToBillingEntity(productKey: string): string | undefined {
    switch (productKey) {
        case 'engageit': return LagoBillingEntity.ENGAGEIT
        default: return undefined
    }
}

/**
 * Map an `flobyte_plan_definition.name` to a Lago plan code.
 * Anything not listed falls back to `${productKey}-starter` for aistack,
 * or the product-specific default tier for other products.
 */
function planNameToLagoCode(planName: string | null | undefined, productKey: string): string {
    switch (planName) {
        case 'Starter': return 'aistack-starter'
        case 'Business': return 'aistack-business'
        case 'Business Pro': return 'aistack-business-pro'
        case 'Enterprise': return 'aistack-enterprise'
        case 'Growth Edition': return 'growth-os'
        case 'Print Shop': return 'growth-print-shop'
        case 'Memory Free': return 'memory-free'
        case 'Memory Starter': return 'memory-starter'
        case 'Memory Growth': return 'memory-growth'
        case 'Memory Pro': return 'memory-pro'
        case 'Memory Scale': return 'memory-scale' // legacy — pre-mem0 rename; kept for in-flight subscribers during migration
        case 'Memory Enterprise': return 'memory-enterprise'
        default:
            if (productKey === 'growth') return 'growth-os'
            if (productKey === 'memory') return 'memory-free'
            return 'aistack-starter'
    }
}

export const lagoBillingBridge = (log: FastifyBaseLogger) => ({
    /**
     * Look up a platform's owner email. Cached in-process for 5 minutes.
     * Returns null when the platform / owner can't be resolved.
     */
    async resolveEmail(platformId: string): Promise<string | null> {
        const now = Date.now()
        const hit = platformEmailCache.get(platformId)
        if (hit && hit.expiresAt > now) return hit.email
        try {
            const platform = await platformService.getOneOrThrow(platformId)
            const owner = await userService.getMetaInformation({ id: platform.ownerId })
            if (isNil(owner?.email)) return null
            const email = normalizeEmail(owner.email)
            platformEmailCache.set(platformId, { email, expiresAt: now + PLATFORM_EMAIL_CACHE_TTL_MS })
            return email
        }
        catch (err) {
            log.warn({ err, platformId }, 'resolveEmail failed')
            return null
        }
    },

    async resolveIdentity(platformId: string): Promise<EcosystemIdentity | null> {
        const email = await this.resolveEmail(platformId)
        if (isNil(email)) return null
        return { email, productKey: currentProductKey() }
    },

    invalidateEmailCache(platformId: string): void {
        platformEmailCache.delete(platformId)
    },

    /**
     * Resolve a platform to its memory Lago customer external_id.
     *
     * MemMesh has a DEDICATED Lago org selected by the API key, so this is
     * purely deterministic: the customer external_id IS the `platformId`. No DB,
     * no email lookup, no backfill. Returns a struct (not a bare string) so call
     * sites stay uniform and a future variant could fail-soft to null.
     */
    resolveLagoCustomer(platformId: string): { externalId: string } {
        return { externalId: memoryCustomerExternalId(platformId) }
    },

    /**
     * List the plans defined in the (memory) Lago org — the source of truth for
     * what's assignable. Returns [] when Lago is disabled/unreachable so callers
     * degrade gracefully rather than throwing. MemMesh is a dedicated org, so
     * every plan here is a memory plan; no filtering needed.
     */
    async listPlans(): Promise<Array<{ code: string, name: string, interval: string, amountCents: number, currency: string }>> {
        const client = getClient(log)
        if (isNil(client)) return []
        try {
            const plans = await client.plans.list()
            return plans
                .map((p) => ({
                    code: p.code,
                    name: p.name,
                    interval: p.interval,
                    amountCents: p.amount_cents,
                    currency: p.amount_currency,
                }))
                // cheapest first → Free…Enterprise reads naturally in a dropdown
                .sort((a, b) => a.amountCents - b.amountCents)
        }
        catch (err) {
            log.warn({ err }, 'Lago listPlans failed (fail-soft)')
            return []
        }
    },

    /** Resolve a single Lago plan by code (for its canonical display name). */
    async findPlan(code: string): Promise<{ code: string, name: string } | null> {
        const client = getClient(log)
        if (isNil(client)) return null
        try {
            const p = await client.plans.findByCode(code)
            return p ? { code: p.code, name: p.name } : null
        }
        catch (err) {
            log.warn({ err, code }, 'Lago findPlan failed (fail-soft)')
            return null
        }
    },

    /**
     * Idempotently mirror an account + its product subscription to Lago.
     *
     * Identity depends on the product:
     *   - memory: customer external_id = `platformId`, subscription external_id
     *     = `${platformId}-memory` (MemMesh's dedicated org is selected by the
     *     API key, so no billing-entity scoping). Requires `platformId`.
     *   - everything else: customer external_id = owner email, subscription
     *     external_id = `${email}-${productKey}`, scoped to the product's
     *     billing entity.
     *
     * Wires the customer to our Stripe provider (or links an existing Stripe
     * customer if provided). If the subscription external_id already exists,
     * Lago performs an in-place plan change.
     *
     * Fail-soft: errors are logged but never re-thrown.
     */
    async provisionAccount(args: {
        email: string
        productKey: string
        platformId?: string
        accountName?: string
        planName: string | null | undefined
        existingStripeCustomerId?: string | null
        /**
         * Explicit Lago plan code. When set it's used verbatim, skipping the
         * planName→code mapping — used when the caller already picked a real
         * Lago plan (e.g. the admin Assign Plan dropdown, sourced from Lago).
         */
        planCode?: string
    }): Promise<boolean> {
        const client = getClient(log)
        if (isNil(client)) return false

        const email = normalizeEmail(args.email)
        const isMemory = args.productKey === 'memory'
        if (isMemory && isNil(args.platformId)) {
            log.warn({ email }, 'provisionAccount(memory) skipped: platformId required')
            return false
        }
        const planCode = args.planCode ?? planNameToLagoCode(args.planName, args.productKey)
        const customerId = isMemory
            ? memoryCustomerExternalId(args.platformId!)
            : customerExternalId(email)
        const subExternalId = isMemory
            ? memorySubscriptionExternalId(args.platformId!)
            : subscriptionExternalId(email, args.productKey)

        // No billing_entity_code for memory: the whole MemMesh Lago org is the
        // isolation boundary now.
        const billingEntityCode = productKeyToBillingEntity(args.productKey)

        try {
            await client.customers.upsert({
                external_id: customerId,
                name: args.accountName ?? email,
                email,
                currency: 'USD',
                ...(billingEntityCode ? { billing_entity_code: billingEntityCode } : {}),
                ...(args.existingStripeCustomerId
                    ? {
                        billing_configuration: {
                            payment_provider: 'stripe',
                            provider_customer_id: args.existingStripeCustomerId,
                        },
                    }
                    : {}),
            })

            await client.subscriptions.create({
                external_customer_id: customerId,
                external_id: subExternalId,
                plan_code: planCode,
            })

            // Provision the 5 standard wallets so the customer can purchase
            // credits / minutes / SMS top-ups self-service from the Lago
            // portal (or via the in-app Purchase Credits buttons). Fail-soft
            // — wallet creation failures don't block the customer from being
            // subscribed. Memory has no credit wallets (different metering
            // model + its own dedicated org), so skip them there.
            if (!isMemory) {
                await this.ensureWalletsForCustomer(email)
            }

            log.info({ email, productKey: args.productKey, planCode }, 'Lago provisioned account')
            return true
        }
        catch (err) {
            log.error({ err, email, productKey: args.productKey, planCode },
                'Lago provisionAccount failed (fail-soft)')
            return false
        }
    },

    /** Convenience wrapper for use right after createInitialPlan. */
    async provisionFromInitialPlan(args: {
        platformId: string
        owner: UserWithMetaInformation | null | undefined
        planName: string | null | undefined
        stripeCustomerId: string | null | undefined
    }): Promise<boolean> {
        if (isNil(args.owner?.email)) {
            log.warn({ platformId: args.platformId }, 'provisionFromInitialPlan skipped: no owner email')
            return false
        }
        const accountName = `${args.owner.firstName ?? ''} ${args.owner.lastName ?? ''}`.trim() || args.owner.email
        return this.provisionAccount({
            email: args.owner.email,
            productKey: currentProductKey(),
            platformId: args.platformId,
            accountName,
            planName: args.planName,
            existingStripeCustomerId: args.stripeCustomerId,
        })
    },

    /**
     * Change a Lago subscription's plan_code (within the same product).
     */
    async changePlan(args: {
        email: string
        productKey: string
        newPlanName: string
    }): Promise<boolean> {
        const client = getClient(log)
        if (isNil(client)) return false
        const email = normalizeEmail(args.email)
        const planCode = planNameToLagoCode(args.newPlanName, args.productKey)
        try {
            await client.subscriptions.create({
                external_customer_id: customerExternalId(email),
                external_id: subscriptionExternalId(email, args.productKey),
                plan_code: planCode,
            })
            log.info({ email, productKey: args.productKey, planCode }, 'Lago plan change applied')
            return true
        }
        catch (err) {
            log.error({ err, email, productKey: args.productKey, planCode }, 'Lago changePlan failed (fail-soft)')
            return false
        }
    },

    /** Terminate a Lago subscription for a given (email, product). */
    async terminateSubscription(args: { email: string, productKey: string }): Promise<boolean> {
        const client = getClient(log)
        if (isNil(client)) return false
        const email = normalizeEmail(args.email)
        try {
            await client.subscriptions.terminate(subscriptionExternalId(email, args.productKey))
            log.info({ email, productKey: args.productKey }, 'Lago subscription terminated')
            return true
        }
        catch (err) {
            log.error({ err, email, productKey: args.productKey },
                'Lago terminateSubscription failed (fail-soft)')
            return false
        }
    },

    /**
     * Read aggregated period-to-date usage for the platform's subscription on
     * the current product. Returns units per Lago billable_metric code, or
     * null if Lago is disabled / unreachable / identity unresolved. Callers
     * should treat null as "I don't know" and fall back to default-allow on
     * outage (don't block paying customers when Lago is down).
     */
    async getMeterUsage(platformId: string): Promise<Record<string, number> | null> {
        const client = getClient(log)
        if (isNil(client)) return null
        // PLATFORM-keyed: both the customer and subscription external_ids derive
        // deterministically from platformId (MemMesh's dedicated Lago org).
        try {
            return await client.customers.currentUsage(
                memoryCustomerExternalId(platformId),
                memorySubscriptionExternalId(platformId),
            )
        }
        catch (err) {
            log.warn({ err, platformId }, 'Lago currentUsage failed (fail-soft)')
            return null
        }
    },

    /**
     * Report a usage event. `platformId` is included in event properties for
     * analytics (so we can attribute usage back to the originating workspace),
     * but routing uses the email-derived subscription external_id.
     */
    async reportUsage(args: {
        platformId: string
        metricCode: string
        transactionId: string
        properties?: Record<string, string | number | boolean>
    }): Promise<boolean> {
        const client = getClient(log)
        if (isNil(client)) return false
        // PLATFORM-keyed: the Lago event routes by the platform's memory
        // subscription external_id (`${platformId}-memory`), derived
        // deterministically — no email lookup.
        try {
            await client.events.report({
                transaction_id: args.transactionId,
                external_subscription_id: memorySubscriptionExternalId(args.platformId),
                code: args.metricCode,
                properties: {
                    ...args.properties,
                    platform_id: args.platformId,  // analytics tag
                },
            })
            return true
        }
        catch (err) {
            log.error({ err, platformId: args.platformId, metricCode: args.metricCode },
                'Lago reportUsage failed (fail-soft)')
            return false
        }
    },

    /**
     * Hosted customer-portal URL for the email's Lago customer.
     * Returns null when Lago is disabled or the customer isn't provisioned.
     *
     * We pass `return_to` = this app's /billing URL so lago-front can bounce
     * the user back here when their portal JWT expires (12h). The /billing
     * page reads `?refresh=1` and replaces the tab with a fresh portal URL,
     * so a stale portal tab self-heals.
     */
    async getCustomerPortalUrl(email: string): Promise<string | null> {
        return this.getCustomerPortalUrlByExternalId(customerExternalId(email))
    },

    /**
     * Hosted-portal URL for an already-resolved Lago customer external_id.
     * The PLATFORM-keyed primitive; `getCustomerPortalUrl(email)` is the
     * legacy email-keyed wrapper kept for existing call sites.
     */
    async getCustomerPortalUrlByExternalId(externalId: string): Promise<string | null> {
        const client = getClient(log)
        if (isNil(client)) return null
        try {
            const frontendUrl = system.get(WorkerSystemProp.FRONTEND_URL)
            const returnTo = frontendUrl
                ? `${frontendUrl.replace(/\/$/, '')}/platform/setup/billing`
                : undefined
            return await client.customers.portalUrl(externalId, returnTo)
        }
        catch (err) {
            log.warn({ err, externalId }, 'Lago portal URL fetch failed (fail-soft)')
            return null
        }
    },

    /**
     * Convenience: resolves the platform's memory Lago customer (= platformId)
     * then fetches the hosted portal URL. Platform-keyed.
     */
    async getCustomerPortalUrlForPlatform(platformId: string): Promise<string | null> {
        const customer = this.resolveLagoCustomer(platformId)
        return this.getCustomerPortalUrlByExternalId(customer.externalId)
    },

    /**
     * Ensure the 5 standard wallets exist for this customer. Idempotent —
     * if a wallet with the same name already exists, it's left alone.
     * Called from `provisionAccount` for new signups + the backfill script.
     *
     * Returns count of wallets created (0 = all already existed).
     */
    async ensureWalletsForCustomer(email: string): Promise<number> {
        const client = getClient(log)
        if (isNil(client)) return 0
        const externalId = customerExternalId(email)
        try {
            const existing = await client.wallets.listByCustomer(externalId)
            const existingNames = new Set(existing.map((w) => w.name).filter((n): n is string => !isNil(n)))
            let created = 0
            for (const w of STANDARD_WALLETS) {
                if (existingNames.has(w.name)) continue
                await client.wallets.create({
                    external_customer_id: externalId,
                    name: w.name,
                    rate_amount: w.rateAmount,
                    currency: 'USD',
                })
                log.info({ email, walletName: w.name }, 'Created Lago wallet')
                created++
            }
            return created
        }
        catch (err) {
            log.error({ err, email }, 'ensureWalletsForCustomer failed (fail-soft)')
            return 0
        }
    },

    /**
     * Top up a named wallet for a customer. Lago invoices via its Stripe
     * integration if a payment method exists on the customer; otherwise
     * the transaction stays pending until the customer adds one through
     * the portal. Returns the wallet (with updated balance) or null.
     */
    async buyCredits(args: {
        email: string
        walletName: WalletName
        paidCredits: string  // integer string, e.g. "10000"
    }): Promise<boolean> {
        const client = getClient(log)
        if (isNil(client)) return false
        const externalId = customerExternalId(args.email)
        try {
            const wallet = await client.wallets.findByCustomerAndName(externalId, args.walletName)
            if (isNil(wallet)) {
                log.warn({ email: args.email, walletName: args.walletName },
                    'buyCredits: wallet not found; creating now')
                await this.ensureWalletsForCustomer(args.email)
                const created = await client.wallets.findByCustomerAndName(externalId, args.walletName)
                if (isNil(created)) {
                    log.error({ email: args.email }, 'buyCredits: wallet still missing after ensure')
                    return false
                }
                await client.wallets.topUp({
                    wallet_id: created.lago_id,
                    paid_credits: args.paidCredits,
                })
            }
            else {
                await client.wallets.topUp({
                    wallet_id: wallet.lago_id,
                    paid_credits: args.paidCredits,
                })
            }
            log.info({ email: args.email, walletName: args.walletName, paidCredits: args.paidCredits },
                'Lago wallet top-up applied')
            return true
        }
        catch (err) {
            log.error({ err, email: args.email, walletName: args.walletName },
                'Lago buyCredits failed (fail-soft)')
            return false
        }
    },

    /**
     * Sync customer-portal visibility tags to a Lago plan's metadata.
     * Called from the Plan Management UI on plan-definition save.
     * Fail-soft: returns false on error (Lago down, plan not in Lago, etc.)
     * so admin save isn't blocked.
     */
    async syncPlanVisibility(args: {
        planCode: string
        isBundle: boolean
        hiddenInCustomerPortal: boolean
        visibleToProductKeys: string[]
    }): Promise<boolean> {
        const client = getClient(log)
        if (isNil(client)) return false

        const metadata: Record<string, string> = {}
        if (args.isBundle) metadata.bundle = 'true'
        if (args.hiddenInCustomerPortal) metadata.hidden_in_portal = 'true'
        if (args.visibleToProductKeys.length > 0) {
            metadata.visible_to_products = args.visibleToProductKeys.join(',')
        }

        try {
            await client.plans.updateMetadata(args.planCode, metadata)
            log.info({ planCode: args.planCode, metadata }, 'Synced plan visibility to Lago')
            return true
        }
        catch (err) {
            log.warn({ err, planCode: args.planCode },
                'Lago syncPlanVisibility failed (fail-soft; plan may not exist in Lago yet)')
            return false
        }
    },
})

export const lagoBillingBridgeExports = {
    planNameToLagoCode,
    subscriptionExternalId,
    customerExternalId,
    currentProductKey,
    normalizeEmail,
}
