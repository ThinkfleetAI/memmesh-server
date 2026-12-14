import { AppSystemProp } from '@activepieces/server-shared'
import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'

import { SystemJobName } from '../helper/system-jobs/common'
import { systemJobHandlers } from '../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../helper/system-jobs/system-job'
import { system } from '../helper/system/system'
import { platformRepo } from '../platform/platform.service'

import { billingSyncService } from './billing-sync-service'

/**
 * License-state reconcile.
 *
 * `platform_license_state` — the engine-facing cap table — is normally kept
 * current by the Lago webhook (`/v1/lago-webhook`) on every `subscription.*`
 * event. But a webhook is a single delivery: if a subscription predates the
 * webhook wiring, the endpoint was briefly down, or Lago dropped the event,
 * the platform never gets a row and the engine silently caps it at the 500
 * free-tier limit — an enterprise customer throttled with no failing request
 * anywhere to alert on.
 *
 * This hourly job re-derives every platform's tier/caps from Lago via
 * `billingSyncService.syncPlatform` (the same idempotent path the webhook
 * calls) so drift self-heals. `applyNoSubscriptionDefault` was hardened to
 * preserve a known-good row on the fallback (billing-unreachable) path, so a
 * transient Lago outage during a reconcile can't mass-downgrade enterprise
 * platforms.
 *
 * Env-gated OFF by default (`AP_MEMORY_LICENSE_RECONCILE_ENABLED`) — it hits
 * the Lago API once per platform, so it stays dark until deliberately enabled
 * after review, exactly like the consolidation job.
 */
export const licenseReconcileModule: FastifyPluginAsyncTypebox = async (app) => {
    systemJobHandlers.registerJobHandler(SystemJobName.LICENSE_STATE_RECONCILE, async () => {
        const log = app.log

        if (process.env.AP_MEMORY_LICENSE_RECONCILE_ENABLED !== 'true') {
            log.debug('license-state-reconcile: disabled (AP_MEMORY_LICENSE_RECONCILE_ENABLED != true)')
            return
        }
        // Never run without a Lago key: syncPlatform would resolve every
        // platform to the no-subscription fallback. The fallback path now
        // preserves existing rows, but a keyless run is pure waste — abort.
        if (!system.get(AppSystemProp.LAGO_API_KEY)) {
            log.warn('license-state-reconcile: AP_LAGO_API_KEY not set, skipping')
            return
        }

        const sync = billingSyncService(log)
        const platforms = await platformRepo().find()

        let synced = 0
        let paid = 0
        let fallback = 0
        let failed = 0
        for (const { id } of platforms) {
            try {
                const result = await sync.syncPlatform(id)
                synced++
                if (result.source === 'fallback') fallback++
                if (result.planTier && result.planTier !== 'free') paid++
            }
            catch (err) {
                failed++
                log.warn({ err, platformId: id }, 'license-state-reconcile: platform sync failed')
            }
        }

        log.info(
            { total: platforms.length, synced, paid, fallback, failed },
            'license-state-reconcile: cycle complete',
        )
    })

    app.addHook('onReady', async () => {
        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.LICENSE_STATE_RECONCILE,
                data: {},
                jobId: 'license-state-reconcile-repeating',
            },
            // Hourly at :41 — off the :00 / :15 / :17 / :23 memory jobs.
            schedule: { type: 'repeated', cron: '41 * * * *' },
        })
        app.log.info(
            { enabled: process.env.AP_MEMORY_LICENSE_RECONCILE_ENABLED === 'true' },
            'License state reconcile job registered (hourly, env-gated)',
        )
    })
}
