import {encodePathSegment, LagoHttp } from './lago-http'
import { CreateCustomerRequest, LagoCustomer } from './types'

/**
 * Default `billing_configuration` to wire the customer to our Stripe
 * connector AND trigger eager Stripe-customer creation. Lago's API silently
 * skips Stripe wiring unless `sync_with_provider: true` (or
 * `provider_customer_id`) is set — see lago-api/app/services/customers/
 * upsert_from_api_service.rb#create_billing_configuration.
 *
 * Callers can override (e.g. to pass an existing `provider_customer_id`
 * during backfill from legacy Stripe customers).
 */
function withStripeDefault(req: CreateCustomerRequest): CreateCustomerRequest {
    if (req.billing_configuration !== undefined) return req
    return {
        ...req,
        billing_configuration: {
            payment_provider: 'stripe',
            sync_with_provider: true,
        },
    }
}

export const customersService = (http: LagoHttp) => ({
    async create(req: CreateCustomerRequest): Promise<LagoCustomer> {
        const res = await http.post<{ customer: LagoCustomer }>(
            '/customers', { customer: withStripeDefault(req) },
        )
        return res.customer
    },

    async findByExternalId(externalId: string): Promise<LagoCustomer | null> {
        const res = await http.getOrNull<{ customer: LagoCustomer }>(
            `/customers/${encodePathSegment(externalId)}`,
        )
        return res?.customer ?? null
    },

    /** Idempotent create-or-fetch. Always returns a valid customer. */
    async upsert(req: CreateCustomerRequest): Promise<LagoCustomer> {
        const existing = await this.findByExternalId(req.external_id)
        if (existing) return existing
        return this.create(req)
    },

    /** Delete is destructive in Lago — use with care. */
    async deleteByExternalId(externalId: string): Promise<void> {
        await http.delete(`/customers/${encodePathSegment(externalId)}`)
    },

    /**
     * Returns the URL to Lago's hosted customer portal for self-service.
     * `returnTo` is appended as `?return_to=<encoded>` to the generated
     * URL — lago-front uses it to bounce the user back when the portal
     * JWT expires (see /billing ?refresh=1 flow).
     */
    async portalUrl(externalId: string, returnTo?: string): Promise<string> {
        const path = `/customers/${encodePathSegment(externalId)}/portal_url`
        const url = returnTo
            ? `${path}?return_to=${encodeURIComponent(returnTo)}`
            : path
        const res = await http.get<{ customer: { portal_url: string } }>(url)
        return res.customer.portal_url
    },

    /**
     * Read aggregated period-to-date usage for one subscription. Returns the
     * unit count per billable_metric code. Lago is the source of truth — use
     * this for at-gate quota checks on flow-limit features (predictions,
     * events ingested). Cache TTL guidance: 30-60s at the call site.
     */
    async currentUsage(
        externalCustomerId: string,
        externalSubscriptionId: string,
    ): Promise<Record<string, number>> {
        const url = `/customers/${encodePathSegment(externalCustomerId)}/current_usage`
            + `?external_subscription_id=${encodeURIComponent(externalSubscriptionId)}`
        const res = await http.getOrNull<{
            customer_usage: {
                charges_usage: Array<{
                    units: string | number
                    billable_metric: { code: string }
                }>
            }
        }>(url)
        if (!res) return {}
        const out: Record<string, number> = {}
        for (const c of res.customer_usage.charges_usage) {
            const n = typeof c.units === 'number' ? c.units : Number(c.units)
            out[c.billable_metric.code] = Number.isFinite(n) ? n : 0
        }
        return out
    },
})

export type CustomersService = ReturnType<typeof customersService>
