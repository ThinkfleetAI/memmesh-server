import { FastifyBaseLogger } from 'fastify'
import { Server } from 'socket.io'
import { scheduledTaskService } from '../../scheduled-task/scheduled-task-service'
import { SystemJobName } from './common'
import { systemJobHandlers } from './job-handlers'

/**
 * Registers system job handlers for the memory product.
 *
 * The internal-app-derived job catalog included handlers for flows,
 * chatbot agent execution, knowledge-base source sync, commerce
 * backfill, lead-scrape, lattice monitor/prediction, engagement
 * rules, etc. All of those modules were stripped in Phase 0h; this
 * file now only wires the memory-relevant handlers.
 *
 * @param log - Fastify logger
 * @param _socketIo - Socket.IO server (kept in the signature for parity
 *   with the upstream API; unused now)
 */
export function registerAllSystemJobHandlers(log: FastifyBaseLogger, _socketIo?: Server): void {
    systemJobHandlers.registerJobHandler(SystemJobName.SCHEDULED_TASK, async (data) => {
        const task = await scheduledTaskService(log).getOne(data.scheduledTaskId)
        if (!task || !task.enabled) {
            log.info({ scheduledTaskId: data.scheduledTaskId }, 'Scheduled task missing or disabled, skipping')
            return
        }
        await scheduledTaskService(log).updateLastRunAt(task.id)
        log.info({ scheduledTaskId: task.id }, 'Scheduled task tick (memory product: no dispatch)')
    })

    // Lattice pattern monitor — every 15 min, walk active
    // behavior_pattern memory items whose nextExpectedAt has elapsed
    // and emit pattern_break contact events. Lazy-imported so the
    // module dep stays loose.
    systemJobHandlers.registerJobHandler(SystemJobName.LATTICE_PATTERN_MONITOR, async () => {
        const { latticeMonitorService } = await import('../../lattice/lattice-monitor-service')
        await latticeMonitorService(log).tick()
    })

    systemJobHandlers.registerJobHandler(SystemJobName.LATTICE_PREDICTION_TICK, async () => {
        const { latticePredictionService } = await import('../../lattice/lattice-prediction-service')
        await latticePredictionService(log).tick()
    })

    // Secrets broker — lazily expire elapsed access grants (global, all tenants).
    systemJobHandlers.registerJobHandler(SystemJobName.SECRET_GRANT_SWEEP, async () => {
        const { secretBrokerService } = await import('../../secret/secret-broker-service')
        const expired = await secretBrokerService(log).sweepExpired()
        if (expired > 0) {
            log.info({ expired }, 'secret-grant-sweep: flipped elapsed grants to expired')
        }
    })
}
