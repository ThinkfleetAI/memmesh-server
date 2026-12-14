import {
    apId,
    Brain,
    BrainPricingModel,
    grossCentsFor,
    inferenceCostCentsFor,
    isNil,
    Payout,
    PayoutStatus,
    SellerEarningsResponse,
    splitRevenue,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In } from 'typeorm'
import { brainRepository } from '../brain/brain-service'
import { repoFactory } from '../core/db/repo-factory'
import { brainUsageService } from './brain-usage.service'
import { PayoutEntity } from './marketplace-entity'
import { marketplaceSettingsService } from './marketplace-settings.service'
import { sellerAccountRepository, sellerAccountService } from './seller-account.service'

export const payoutRepository = repoFactory<Payout>(PayoutEntity)

/**
 * Settlement — turn a period's attributed usage into money in sellers' accounts
 * (runbook §13.5; MR-14 accept: "a test seller's brain accrues metered revenue
 * and pays out minus take rate").
 *
 * Ordering is deliberate and matters:
 *
 *   1. Compute gross from OUR ledger (never from Lago telemetry).
 *   2. Take the platform's cut off the top, at the CURRENT take rate, and
 *      snapshot that rate onto the payout row — settings move, history mustn't.
 *   3. Write the payout row FIRST, then transfer. If we transferred first and
 *      then crashed, we'd have paid money we have no record of. This way the
 *      worst case is a PENDING row we can retry — money is never sent twice,
 *      because the Stripe transfer is idempotency-keyed on the payout id.
 *   4. Below the minimum, don't transfer: carry the balance forward. Cutting a
 *      $0.12 transfer just donates the fee to Stripe.
 */
export const settlementService = (log: FastifyBaseLogger) => ({
    /**
     * Settle one seller for one period. Idempotent: the unique index on
     * (projectId, periodStart) means a second run for the same period is a
     * no-op rather than a double payment.
     */
    async settleSeller(args: {
        sellerProjectId: string
        periodStart: Date
        periodEnd: Date
    }): Promise<Payout | null> {
        const { sellerProjectId, periodStart, periodEnd } = args
        const settings = await marketplaceSettingsService.get()

        const existing = await payoutRepository().findOneBy({
            projectId: sellerProjectId,
            periodStart: periodStart.toISOString(),
        })
        if (!isNil(existing)) {
            log.info({ sellerProjectId, periodStart }, 'Period already settled; skipping')
            return existing
        }

        const usage = brainUsageService(log)
        const [calls, subs] = await Promise.all([
            usage.callsBySellerBrain({ sellerProjectId, periodStart, periodEnd }),
            usage.subscriptionsBySellerBrain(sellerProjectId),
        ])

        const brainIds = [...new Set([...calls.map((c) => c.brainId), ...subs.map((s) => s.brainId)])]
        if (brainIds.length === 0) {
            return null
        }
        const brains: Brain[] = await brainRepository().findBy({ id: In(brainIds) })

        const lineItems = brains
            .filter((brain) => brain.pricingModel !== BrainPricingModel.FREE)
            .map((brain) => {
                const brainCalls = calls.find((c) => c.brainId === brain.id)?.calls ?? 0
                const brainSubs = subs.find((s) => s.brainId === brain.id)?.subscriptions ?? 0
                return {
                    brainId: brain.id,
                    brainExternalId: brain.externalId,
                    calls: brainCalls,
                    subscriptions: brainSubs,
                    grossCents: grossCentsFor({
                        pricing: {
                            pricingModel: brain.pricingModel,
                            pricePerCallMicros: brain.pricePerCallMicros,
                            monthlyPriceCents: brain.monthlyPriceCents,
                        },
                        calls: brainCalls,
                        subscriptions: brainSubs,
                    }),
                }
            })
            .filter((item) => item.grossCents > 0)

        const grossCents = lineItems.reduce((sum, item) => sum + item.grossCents, 0)
        if (grossCents === 0) {
            return null
        }

        // The inference we fronted so this seller's PAID brains never went dark.
        // We served the calls uncapped; now we recover the COGS from the revenue
        // those same calls earned. See mcp-service.chargeSellerInference.
        const paidBrainIds = new Set(
            brains.filter((b) => b.pricingModel !== BrainPricingModel.FREE).map((b) => b.id),
        )
        const servedUnits = calls
            .filter((c) => paidBrainIds.has(c.brainId))
            .reduce((sum, c) => sum + c.inferenceUnits, 0)
        const inferenceCents = inferenceCostCentsFor(
            servedUnits,
            settings.inferenceCostPerUnitMicros,
        )

        const { platformFeeCents, inferenceCostCents, sellerNetCents } = splitRevenue(
            grossCents,
            settings.takeRateBps,
            inferenceCents,
        )
        const account = await sellerAccountService(log).getByProjectId(sellerProjectId)

        // Everything the seller has earned but not been paid: this period's net
        // plus whatever previously fell below the payout threshold.
        const carriedIn = account?.pendingBalanceCents ?? 0
        const payableCents = sellerNetCents + carriedIn

        const canPay = !isNil(account)
            && account.payoutsEnabled
            && settings.payoutsEnabled
            && payableCents >= settings.minPayoutCents

        const payout = await payoutRepository().save({
            id: apId(),
            projectId: sellerProjectId,
            periodStart: periodStart.toISOString(),
            periodEnd: periodEnd.toISOString(),
            grossCents,
            platformFeeCents,
            inferenceCostCents,                  // COGS we fronted, recovered here
            netCents: sellerNetCents,
            takeRateBps: settings.takeRateBps,   // snapshot — settings drift, history shouldn't
            currency: settings.currency,
            status: canPay ? PayoutStatus.PENDING : PayoutStatus.CARRIED_FORWARD,
            stripeTransferId: null,
            failureReason: null,
            lineItems,
        })

        if (!canPay) {
            // Bank it against the next settlement.
            if (!isNil(account)) {
                await sellerAccountRepository().update(
                    { id: account.id },
                    { pendingBalanceCents: payableCents },
                )
            }
            log.info(
                { sellerProjectId, payableCents, minPayoutCents: settings.minPayoutCents, payoutsEnabled: settings.payoutsEnabled },
                'Earnings carried forward (below threshold, payouts disabled, or seller not onboarded)',
            )
            return payout
        }

        try {
            const transferId = await sellerAccountService(log).transfer({
                stripeAccountId: account!.stripeAccountId,
                netCents: payableCents,
                currency: settings.currency,
                // The payout id — a retry of this settlement reuses it, so Stripe
                // dedupes rather than paying twice.
                idempotencyKey: payout.id,
                description: `MemMesh brain earnings ${periodStart.toISOString().slice(0, 10)} – ${periodEnd.toISOString().slice(0, 10)}`,
            })
            await payoutRepository().update(
                { id: payout.id },
                { status: PayoutStatus.PAID, stripeTransferId: transferId },
            )
            await sellerAccountRepository().update(
                { id: account!.id },
                {
                    pendingBalanceCents: 0,
                    lifetimePaidCents: (account!.lifetimePaidCents ?? 0) + payableCents,
                },
            )
            log.info({ sellerProjectId, payableCents, transferId }, 'Seller paid out')
            return { ...payout, status: PayoutStatus.PAID, stripeTransferId: transferId }
        }
        catch (err) {
            const failureReason = err instanceof Error ? err.message : 'unknown Stripe error'
            await payoutRepository().update(
                { id: payout.id },
                { status: PayoutStatus.FAILED, failureReason },
            )
            // Money did NOT move — keep it owed to the seller so a retry pays it.
            if (!isNil(account)) {
                await sellerAccountRepository().update(
                    { id: account.id },
                    { pendingBalanceCents: payableCents },
                )
            }
            log.error({ err, sellerProjectId, payoutId: payout.id }, 'Payout transfer FAILED')
            return { ...payout, status: PayoutStatus.FAILED, failureReason }
        }
    },

    /** Settle every seller with activity in the period. Driven by the monthly job. */
    async settleAll(periodStart: Date, periodEnd: Date): Promise<{ settled: number, paid: number }> {
        const sellers = await brainUsageService(log).sellersWithActivity(periodStart, periodEnd)
        let settled = 0
        let paid = 0
        for (const sellerProjectId of sellers) {
            const payout = await settlementService(log).settleSeller({ sellerProjectId, periodStart, periodEnd })
            if (isNil(payout)) continue
            settled++
            if (payout.status === PayoutStatus.PAID) paid++
        }
        log.info({ settled, paid, periodStart, periodEnd }, 'Marketplace settlement run complete')
        return { settled, paid }
    },

    /** The seller's earnings dashboard. */
    async earnings(sellerProjectId: string): Promise<SellerEarningsResponse> {
        const settings = await marketplaceSettingsService.get()
        const account = await sellerAccountService(log).getByProjectId(sellerProjectId)
        const payouts = await payoutRepository().find({
            where: { projectId: sellerProjectId },
            order: { periodStart: 'DESC' },
            take: 24,
        })

        // Revenue accrued since the current period began (i.e. not yet settled).
        const periodStart = startOfMonthUtc(new Date())
        const now = new Date()
        const usage = brainUsageService(log)
        const [calls, subs] = await Promise.all([
            usage.callsBySellerBrain({ sellerProjectId, periodStart, periodEnd: now }),
            usage.subscriptionsBySellerBrain(sellerProjectId),
        ])
        const brainIds = [...new Set([...calls.map((c) => c.brainId), ...subs.map((s) => s.brainId)])]
        const brains: Brain[] = brainIds.length > 0
            ? await brainRepository().findBy({ id: In(brainIds) })
            : []
        const currentPeriodGrossCents = brains.reduce((sum, brain) => sum + grossCentsFor({
            pricing: {
                pricingModel: brain.pricingModel,
                pricePerCallMicros: brain.pricePerCallMicros,
                monthlyPriceCents: brain.monthlyPriceCents,
            },
            calls: calls.find((c) => c.brainId === brain.id)?.calls ?? 0,
            subscriptions: subs.find((s) => s.brainId === brain.id)?.subscriptions ?? 0,
        }), 0)

        return {
            pendingBalanceCents: account?.pendingBalanceCents ?? 0,
            lifetimePaidCents: account?.lifetimePaidCents ?? 0,
            currency: settings.currency,
            currentPeriodGrossCents,
            payouts,
        }
    },
})

export function startOfMonthUtc(d: Date): Date {
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
}

/** The month that just ended — what a settlement run on the 1st should settle. */
export function lastCompleteMonthUtc(now: Date): { periodStart: Date, periodEnd: Date } {
    const periodEnd = startOfMonthUtc(now)
    const periodStart = new Date(Date.UTC(periodEnd.getUTCFullYear(), periodEnd.getUTCMonth() - 1, 1))
    return { periodStart, periodEnd }
}
