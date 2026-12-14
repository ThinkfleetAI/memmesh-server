import { FlowRunStatus, TelemetryEventName } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyPluginAsync } from 'fastify'
import { Between, In, LessThan } from 'typeorm'
import { entitiesMustBeOwnedByCurrentProject } from '../../authentication/authorization'
import { SystemJobData, SystemJobName } from '../../helper/system-jobs/common'
import { systemJobHandlers } from '../../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { telemetry } from '../../helper/telemetry.utils'
import { engineResponseWatcher } from '../../workers/engine-response-watcher'
import { flowRunController } from './flow-run-controller'
import { flowRunRepo } from './flow-run-service'
import { flowRunLogsController } from './logs/flow-run-logs-controller'


export const flowRunModule: FastifyPluginAsync = async (app) => {
    app.addHook('preSerialization', entitiesMustBeOwnedByCurrentProject)
    await app.register(flowRunController, { prefix: '/v1/flow-runs' })
    await app.register(flowRunLogsController, { prefix: '/v1/flow-runs' })
    systemJobHandlers.registerJobHandler(SystemJobName.RUN_TELEMETRY, async (_job: SystemJobData<SystemJobName.RUN_TELEMETRY>) => {
        if (!telemetry(app.log).isEnabled()) {
            return
        }
        app.log.info({
            name: SystemJobName.RUN_TELEMETRY,
        }, 'Run telemetry started')
        const startOfDay = dayjs().startOf('day').toISOString()
        const endOfDay = dayjs().endOf('day').toISOString()
        const projectFlowCounts = await flowRunRepo().createQueryBuilder('flowRun')
            .select('"projectId", "flowId", "environment", COUNT(*) as count')
            .where({
                created: Between(startOfDay, endOfDay),
            })
            .groupBy('"projectId", "flowId", "environment"')
            .getRawMany()
        for (const { projectId, flowId, environment, count } of projectFlowCounts) {
            app.log.info({
                projectId,
                flowId,
                environment,
                count: parseInt(count, 10),
            }, 'Tracking flow run created')
            telemetry(app.log)
                .trackProject(projectId, {
                    name: TelemetryEventName.FLOW_RUN_CREATED,
                    payload: {
                        projectId,
                        flowId,
                        environment,
                        count: parseInt(count, 10),
                    },
                })
                .catch((e) =>
                    app.log.error(e, '[FlowRunService#Start] telemetry.trackProject'),
                )
        }
    })
    await systemJobsSchedule(app.log).upsertJob({
        job: {
            name: SystemJobName.RUN_TELEMETRY,
            data: {},
        },
        schedule: {
            type: 'repeated',
            cron: '0/50 23 * * *',
        },
    })
    // Orphan sweep: fail flow runs stuck in RUNNING/PAUSED for over 30 minutes
    const ORPHAN_THRESHOLD_MINUTES = 30
    systemJobHandlers.registerJobHandler(SystemJobName.FLOW_RUN_ORPHAN_SWEEP, async () => {
        const cutoff = dayjs().subtract(ORPHAN_THRESHOLD_MINUTES, 'minutes').toISOString()
        const orphaned = await flowRunRepo().find({
            where: {
                status: In([FlowRunStatus.RUNNING, FlowRunStatus.PAUSED]),
                startTime: LessThan(cutoff),
            },
            select: ['id', 'status', 'projectId', 'flowId'],
        })
        if (orphaned.length > 0) {
            await flowRunRepo().update(
                orphaned.map(r => r.id),
                { status: FlowRunStatus.INTERNAL_ERROR, finishTime: new Date().toISOString() },
            )
            app.log.warn({
                count: orphaned.length,
                runIds: orphaned.map(r => r.id),
            }, 'Flow run orphan sweep: marked stale runs as INTERNAL_ERROR')
        }
    })
    await systemJobsSchedule(app.log).upsertJob({
        job: {
            name: SystemJobName.FLOW_RUN_ORPHAN_SWEEP,
            data: {},
            jobId: 'flow-run-orphan-sweep-repeating',
        },
        schedule: { type: 'repeated', cron: '*/5 * * * *' },
    })

    await engineResponseWatcher(app.log).init()
}
