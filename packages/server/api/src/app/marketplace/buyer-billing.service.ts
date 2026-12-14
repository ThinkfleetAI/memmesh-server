import {
    apId,
    Brain,
    BrainCharge,
    BrainChargeStatus,
    BrainPricingModel,
    chargesPerCall,
    grossCentsFor,
    isNil,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In } from 'typeorm'
import { brainRepository } from '../brain/brain-service'
import { repoFactory } from '../core/db/repo-factory'
import { databaseConnection } from '../database/database-connection'
import { floBytePlanRepo } from '../flobyte/billing/billing.service'
import { floByteStripeService } from '../flobyte/billing/stripe.service'
import { projectService } from '../project/project-service'
import { BrainChargeEntity } from './marketplace-entity'
import { marketplaceSettingsService } from './marketplace-settings.service'

export const brainChargeRepository = repoFactory<BrainCharge>(BrainChargeEntity)

/**
 * Billing the BUYER for metered brain usage (MR-14b).
 *
 * This closes the loop that would otherwise leave the platform paying sellers
 * out of its own pocket: a seller's per-call price was previously collected
 * from nobody. Now the same `brain_call_ledger` that credits the seller also
 * invoices the buyer, so the books balance by construction — we never pay for a
 * call we didn't bill.
 *
 * ─── Why this is a separate invoice from the tenant's Lago bill ─────────────
 *
 * Two rails, deliberately:
 *
 *   Lago   → the MemMesh SaaS subscription. The tenant pays US for their plan.
 *   Stripe → the marketplace (this file). The buyer pays a SELLER, through us.
 *
 * A marketplace purchase is someone else's goods, so it gets its own bill — the
 * standard marketplace shape, and it keeps a seller's revenue cleanly
 * attributable instead of buried inside a MemMesh plan invoice. It also has to
 * be this way mechanically: the Lago `memory.brain_calls.used` meter has no
 * per-brain rate and no `grouped_by: ['brain_id']`, so it cannot express "$2 per
 * 1,000 calls, owed to seller X."
 *
 * CONSEQUENCE: a tenant who buys brains gets TWO invoices in a month (their Lago
 * plan, and this). That is intended. It also means `memory.brain_calls.used`
 * must never carry an overage charge in Lago — that would bill the same call
 * twice. See the guard comment in scripts/seed-memory-lago.ts.
 *
 * Monthly SUBSCRIPTION fees are NOT handled here: those are real Stripe
 * subscriptions, and Stripe charges and renews them on its own. This service
 * only bills the usage-based part (METERED, and the per-call half of HYBRID).
 */
export const buyerBillingService = (log: FastifyBaseLogger) => ({
    /** Metered usage per brain for one buyer over [start, end). */
    async usageForBuyer(args: {
        buyerProjectId: string
        periodStart: Date
        periodEnd: Date
    }): Promise<{ brainId: string, calls: number }[]> {
        const rows = await databaseConnection().query(
            `SELECT "brainId", SUM("calls")::int AS calls
             FROM "brain_call_ledger"
             WHERE "buyerProjectId" = $1 AND "day" >= $2 AND "day" < $3
             GROUP BY "brainId"`,
            [args.buyerProjectId, args.periodStart, args.periodEnd],
        )
        return rows.map((r: { brainId: string, calls: number }) => ({
            brainId: r.brainId,
            calls: Number(r.calls),
        }))
    },

    async buyersWithUsage(periodStart: Date, periodEnd: Date): Promise<string[]> {
        const rows = await databaseConnection().query(
            `SELECT DISTINCT "buyerProjectId" FROM "brain_call_ledger"
             WHERE "day" >= $1 AND "day" < $2`,
            [periodStart, periodEnd],
        )
        return rows.map((r: { buyerProjectId: string }) => r.buyerProjectId)
    },

    /** What this buyer owes so far in the current, un-invoiced period. */
    async currentPeriodOwedCents(buyerProjectId: string, periodStart: Date): Promise<number> {
        const usage = await buyerBillingService(log).usageForBuyer({
            buyerProjectId,
            periodStart,
            periodEnd: new Date(),
        })
        if (usage.length === 0) return 0
        const brains = await brainRepository().findBy({ id: In(usage.map((u) => u.brainId)) })
        return sumMeteredCents(brains, usage)
    },

    /**
     * Invoice one buyer for a period's metered usage.
     *
     * Idempotent on (buyerProjectId, periodStart) — the unique index means a
     * settlement re-run can't double-bill. Charges are auto-collected against
     * the card captured at checkout.
     */
    async chargeBuyer(args: {
        buyerProjectId: string
        periodStart: Date
        periodEnd: Date
    }): Promise<BrainCharge | null> {
        const { buyerProjectId, periodStart, periodEnd } = args
        const settings = await marketplaceSettingsService.get()

        const existing = await brainChargeRepository().findOneBy({
            buyerProjectId,
            periodStart: periodStart.toISOString(),
        })
        if (!isNil(existing)) {
            log.info({ buyerProjectId, periodStart }, 'Buyer already charged for this period; skipping')
            return existing
        }

        const usage = await buyerBillingService(log).usageForBuyer({ buyerProjectId, periodStart, periodEnd })
        if (usage.length === 0) return null

        const brains = await brainRepository().findBy({ id: In(usage.map((u) => u.brainId)) })
        const lineItems = brains
            .filter((brain) => chargesPerCall(brain.pricingModel))
            .map((brain) => {
                const calls = usage.find((u) => u.brainId === brain.id)?.calls ?? 0
                return {
                    brainId: brain.id,
                    brainExternalId: brain.externalId,
                    calls,
                    grossCents: grossCentsFor({
                        pricing: {
                            pricingModel: brain.pricingModel,
                            pricePerCallMicros: brain.pricePerCallMicros,
                            monthlyPriceCents: null,   // the monthly half is Stripe's, not ours
                        },
                        calls,
                        subscriptions: 0,
                    }),
                }
            })
            .filter((item) => item.grossCents > 0)

        const grossCents = lineItems.reduce((sum, item) => sum + item.grossCents, 0)
        if (grossCents === 0) return null

        const charge = await brainChargeRepository().save({
            id: apId(),
            buyerProjectId,
            periodStart: periodStart.toISOString(),
            periodEnd: periodEnd.toISOString(),
            grossCents,
            currency: settings.currency,
            status: BrainChargeStatus.PENDING,
            stripeInvoiceId: null,
            failureReason: null,
            lineItems,
        })

        // Same master switch as payouts: with it off we still record exactly
        // what everyone owes, but no money moves in either direction.
        if (!settings.payoutsEnabled) {
            log.info({ buyerProjectId, grossCents }, 'Buyer charge recorded but not collected (payouts disabled)')
            return charge
        }

        try {
            const invoiceId = await invoiceBuyer({
                log,
                buyerProjectId,
                grossCents,
                currency: settings.currency,
                lineItems,
                periodStart,
                periodEnd,
                idempotencyKey: charge.id,
            })
            await brainChargeRepository().update(
                { id: charge.id },
                { status: BrainChargeStatus.PAID, stripeInvoiceId: invoiceId },
            )
            log.info({ buyerProjectId, grossCents, invoiceId }, 'Buyer invoiced for brain usage')
            return { ...charge, status: BrainChargeStatus.PAID, stripeInvoiceId: invoiceId }
        }
        catch (err) {
            const failureReason = err instanceof Error ? err.message : 'unknown Stripe error'
            await brainChargeRepository().update(
                { id: charge.id },
                { status: BrainChargeStatus.FAILED, failureReason },
            )
            // The seller is still owed — we do NOT claw back their payout because
            // we failed to collect. Dunning is a separate problem from
            // attribution, and silently under-paying a seller for our collection
            // failure is the wrong trade.
            log.error({ err, buyerProjectId, chargeId: charge.id }, 'Buyer charge FAILED to collect')
            return { ...charge, status: BrainChargeStatus.FAILED, failureReason }
        }
    },

    async chargesForBuyer(buyerProjectId: string): Promise<BrainCharge[]> {
        return brainChargeRepository().find({
            where: { buyerProjectId },
            order: { periodStart: 'DESC' },
            take: 24,
        })
    },

    /** Bill every buyer with usage in the period. Runs BEFORE seller payouts. */
    async chargeAll(periodStart: Date, periodEnd: Date): Promise<{ charged: number, collected: number }> {
        const buyers = await buyerBillingService(log).buyersWithUsage(periodStart, periodEnd)
        let charged = 0
        let collected = 0
        for (const buyerProjectId of buyers) {
            const charge = await buyerBillingService(log).chargeBuyer({ buyerProjectId, periodStart, periodEnd })
            if (isNil(charge)) continue
            charged++
            if (charge.status === BrainChargeStatus.PAID) collected++
        }
        log.info({ charged, collected }, 'Buyer billing run complete')
        return { charged, collected }
    },
})

function sumMeteredCents(brains: Brain[], usage: { brainId: string, calls: number }[]): number {
    return brains
        .filter((b) => chargesPerCall(b.pricingModel))
        .reduce((sum, brain) => sum + grossCentsFor({
            pricing: {
                pricingModel: brain.pricingModel === BrainPricingModel.HYBRID
                    ? BrainPricingModel.METERED   // only the per-call half is ours to invoice
                    : brain.pricingModel,
                pricePerCallMicros: brain.pricePerCallMicros,
                monthlyPriceCents: null,
            },
            calls: usage.find((u) => u.brainId === brain.id)?.calls ?? 0,
            subscriptions: 0,
        }), 0)
}

/** One Stripe invoice, auto-charged, itemised per brain so the buyer can see why. */
async function invoiceBuyer(args: {
    log: FastifyBaseLogger
    buyerProjectId: string
    grossCents: number
    currency: string
    lineItems: { brainExternalId: string, calls: number, grossCents: number }[]
    periodStart: Date
    periodEnd: Date
    idempotencyKey: string
}): Promise<string> {
    const { log, buyerProjectId, currency, lineItems, periodStart, periodEnd } = args

    const stripe = floByteStripeService(log).getStripe()
    if (isNil(stripe)) {
        throw new Error('Stripe is not configured')
    }
    const platformId = await projectService.getPlatformId(buyerProjectId)
    const plan = await floBytePlanRepo().findOneBy({ platformId })
    if (isNil(plan?.stripeCustomerId)) {
        throw new Error(`No Stripe customer for platform ${platformId}`)
    }
    const customerId = plan.stripeCustomerId

    const period = `${periodStart.toISOString().slice(0, 10)} – ${periodEnd.toISOString().slice(0, 10)}`
    const invoice = await stripe.invoices.create(
        {
            customer: customerId,
            collection_method: 'charge_automatically',
            auto_advance: true,
            description: `Brain usage ${period}`,
            metadata: { platformId, buyerProjectId, type: 'brain-usage' },
        },
        { idempotencyKey: `${args.idempotencyKey}-invoice` },
    )
    if (isNil(invoice.id)) {
        throw new Error('Stripe did not return an invoice id')
    }

    // One line per brain: a buyer should never get an opaque lump sum.
    for (const item of lineItems) {
        await stripe.invoiceItems.create({
            customer: customerId,
            invoice: invoice.id,
            amount: item.grossCents,
            currency,
            description: `${item.brainExternalId} — ${item.calls.toLocaleString()} calls`,
        })
    }

    const finalized = await stripe.invoices.finalizeInvoice(invoice.id)
    if (isNil(finalized.id)) {
        throw new Error('Stripe did not return a finalized invoice id')
    }
    await stripe.invoices.pay(finalized.id)
    return finalized.id
}
