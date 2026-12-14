import { ActivepiecesError, apId, ErrorCode, LATEST_JOB_DATA_SCHEMA_VERSION, UserInteractionJobDataWithoutWatchingInformation } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { engineResponseWatcher } from './engine-response-watcher'
import { jobQueue } from './queue/job-queue'
import { JobType } from './queue/queue-manager'

const DEFAULT_TIMEOUT_MS = 60_000

export const userInteractionWatcher = (log: FastifyBaseLogger) => ({
    submitAndWaitForResponse: async <T>(request: UserInteractionJobDataWithoutWatchingInformation, requestId?: string): Promise<T> => {
        const id = requestId ?? apId()
        await jobQueue(log).add({
            id,
            type: JobType.ONE_TIME,
            data: {
                ...request,
                requestId: id,
                webserverId: engineResponseWatcher(log).getServerId(),
                schemaVersion: LATEST_JOB_DATA_SCHEMA_VERSION,
            },
        })
        const response = await engineResponseWatcher(log).oneTimeListener<T | null>(id, true, DEFAULT_TIMEOUT_MS, null)
        if (response === null) {
            log.error({ requestId: id, jobType: request.jobType }, '[userInteractionWatcher] Timed out waiting for engine response')
            throw new ActivepiecesError({
                code: ErrorCode.ENGINE_OPERATION_FAILURE,
                params: {
                    message: 'Engine operation timed out after 60 seconds. The worker may not be processing jobs correctly.',
                },
            })
        }
        return response
    },
})