import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { SystemJobName } from '../helper/system-jobs/common'
import { systemJobsSchedule } from '../helper/system-jobs/system-job'
import { secretController } from './secret-controller'

export const secretModule: FastifyPluginAsyncTypebox = async (app) => {
    // Project-scoped: a project manages its own connector secrets.
    await app.register(secretController, { prefix: '/v1/projects/:projectId/secrets' })

    // Secrets broker: sweep elapsed access grants to `expired` every 15 min, so
    // the audit view stays truthful and the active-grant set stays small. The
    // sweep is a single global UPDATE (tenant-agnostic), so one repeating job
    // covers every platform.
    app.addHook('onReady', async () => {
        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.SECRET_GRANT_SWEEP,
                data: {},
                jobId: 'secret-grant-sweep-repeating',
            },
            schedule: { type: 'repeated', cron: '*/15 * * * *' },
        })
        app.log.info('Secret grant sweep registered (every 15 min)')
    })
}
