import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'

import { SystemJobName } from '../helper/system-jobs/common'
import { systemJobHandlers } from '../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../helper/system-jobs/system-job'
import { buyerBillingService } from './buyer-billing.service'
import { marketplaceSettingsService } from './marketplace-settings.service'
import { lastCompleteMonthUtc, settlementService } from './settlement.service'

/**
 * Monthly marketplace settlement (MR-14).
 *
 * Runs on the 1st and settles the month that just ENDED — never a partial
 * period, so a seller's payout always corresponds to a closed month.
 *
 * Two independent safeties, because this is the job that moves money:
 *   - `marketplace_settings.payoutsEnabled` defaults to FALSE, so on a fresh
 *     deploy this computes and records what everyone is owed but transfers
 *     nothing until a human turns it on.
 *   - The unique index on (projectId, periodStart) makes a re-run idempotent,
 *     and the Stripe transfer is idempotency-keyed on the payout id — so even a
 *     double-fire cannot double-pay.
 */
export const settlementJobModule: FastifyPluginAsyncTypebox = async (app) => {
    systemJobHandlers.registerJobHandler(SystemJobName.MARKETPLACE_SETTLEMENT, async () => {
        const settings = await marketplaceSettingsService.get()
        const { periodStart, periodEnd } = lastCompleteMonthUtc(new Date())

        // COLLECT before you PAY. Both halves derive from the same call ledger,
        // so the totals reconcile; doing it in this order means a collection
        // failure is visible before the money goes out the door.
        const billed = await buyerBillingService(app.log).chargeAll(periodStart, periodEnd)
        const paid = await settlementService(app.log).settleAll(periodStart, periodEnd)

        app.log.info(
            {
                buyersCharged: billed.charged,
                buyersCollected: billed.collected,
                sellersSettled: paid.settled,
                sellersPaid: paid.paid,
                periodStart: periodStart.toISOString(),
                periodEnd: periodEnd.toISOString(),
                takeRateBps: settings.takeRateBps,
                payoutsEnabled: settings.payoutsEnabled,
            },
            settings.payoutsEnabled
                ? 'Marketplace settlement complete'
                : 'Marketplace settlement complete (DRY RUN — payouts disabled in settings; charges and earnings recorded, no money moved)',
        )
    })

    app.addHook('onReady', async () => {
        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.MARKETPLACE_SETTLEMENT,
                data: {},
                jobId: 'marketplace-settlement-repeating',
            },
            // 05:07 UTC on the 1st. After midnight everywhere that matters, and
            // staggered off the on-the-hour jobs.
            schedule: { type: 'repeated', cron: '7 5 1 * *' },
        })
        app.log.info('Marketplace settlement job registered (monthly, 1st @ 05:07 UTC)')
    })
}
