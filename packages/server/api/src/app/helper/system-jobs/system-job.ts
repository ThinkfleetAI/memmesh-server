import { AppSystemProp, apDayjs, apDayjsDuration } from '@activepieces/server-shared'
import { assertNotNullOrUndefined, isNil, spreadIfDefined, tryCatch } from '@activepieces/shared'
import { Job, JobsOptions, Queue, Worker } from 'bullmq'
import { FastifyBaseLogger } from 'fastify'
import { redisConnections } from '../../database/redis-connections'
import { system } from '../system/system'
import { JobSchedule, SystemJobData, SystemJobName, SystemJobSchedule } from './common'
import { systemJobHandlers } from './job-handlers'

const THIRTY_SECONDS = 30_000
const FIVE_MINUTES = apDayjsDuration(5, 'minute').asMilliseconds()
const ONE_DAY = apDayjsDuration(1, 'day').asSeconds()

// Include environment + product identifier in the queue name so
// different products sharing the same Redis instance can never steal
// each other's jobs, even if a Redis DB collision happens by mistake.
// AP_QUEUE_PREFIX is the product slug — memory-qa's configmap sets it
// to "memory" so the resulting queue is "memory-system-job-queue-qa".
// Without the env var, the original "system-job-queue-<env>" name is
// preserved (matches internal-app / flobyte forks).
const envSuffix = system.get(AppSystemProp.ENVIRONMENT) ?? 'prod'
const queuePrefix = process.env.AP_QUEUE_PREFIX
const SYSTEM_JOB_QUEUE = queuePrefix
    ? `${queuePrefix}-system-job-queue-${envSuffix}`
    : `system-job-queue-${envSuffix}`

// Track failed job counts to prevent infinite retry loops
const failedJobCounts = new Map<string, { count: number, lastFailed: number }>()
const MAX_MANUAL_RETRIES = 3
const RETRY_COOLDOWN_MS = 5 * 60 * 1000 // 5 minutes between retries

export let systemJobsQueue: Queue<SystemJobData, unknown, SystemJobName>
let systemJobWorker: Worker<SystemJobData, unknown, SystemJobName>
let workerHealthCheckInterval: ReturnType<typeof setInterval> | undefined

export const systemJobsSchedule = (log: FastifyBaseLogger): SystemJobSchedule => ({
    async init(): Promise<void> {
        const connection = await redisConnections.create()

        const queueConfig = {
            connection,
            defaultJobOptions: {
                attempts: 3,
                backoff: {
                    type: 'exponential' as const,
                    delay: THIRTY_SECONDS,
                },
                removeOnComplete: {
                    age: 3600, // keep completed jobs for 1 hour for debugging
                    count: 100,
                },
                removeOnFail: {
                    age: ONE_DAY,
                    count: 500, // cap failed jobs to prevent queue bloat
                },
            },
        }

        systemJobsQueue = new Queue(SYSTEM_JOB_QUEUE, queueConfig)

        // Clean stale jobs on startup
        try {
            const failedCount = await systemJobsQueue.getFailedCount()
            if (failedCount > 100) {
                log.warn({ failedCount }, 'Cleaning excessive failed jobs on startup')
                await systemJobsQueue.clean(FIVE_MINUTES, 1000, 'failed')
            }
            const delayedCount = await systemJobsQueue.getDelayedCount()
            if (delayedCount > 50) {
                log.warn({ delayedCount }, 'Cleaning excessive delayed jobs on startup')
                await systemJobsQueue.clean(FIVE_MINUTES, 500, 'delayed')
            }
        }
        catch (err) {
            log.warn({ error: err }, 'Failed to clean stale jobs on startup')
        }

        systemJobWorker = new Worker(
            SYSTEM_JOB_QUEUE,
            async (job) => {
                const startTime = Date.now()
                log.info({ name: 'SystemJob#systemJobWorker', jobName: job.name, jobId: job.id }, 'Executing job')

                try {
                    const jobHandler = systemJobHandlers.getJobHandler(job.name)

                    // Add timeout to prevent jobs from hanging forever. Long-
                    // running jobs (agent tasks, bulk memory exports) get the
                    // extended 10-minute window; everything else stays at 60s.
                    const LONG_RUNNING_JOBS: SystemJobName[] = [
                        SystemJobName.AGENT_TASK,
                        SystemJobName.MEMORY_EXPORT_RUN,
                    ]
                    const JOB_TIMEOUT_MS = LONG_RUNNING_JOBS.includes(job.name) ? 600_000 : 60_000
                    const timeoutPromise = new Promise<never>((_, reject) => {
                        setTimeout(() => reject(new Error(`System job ${job.name} timed out after ${JOB_TIMEOUT_MS}ms`)), JOB_TIMEOUT_MS)
                    })

                    await Promise.race([
                        jobHandler(job.data),
                        timeoutPromise,
                    ])

                    const durationMs = Date.now() - startTime
                    log.info({ jobName: job.name, jobId: job.id, durationMs }, 'System job completed')

                    // Clear failure tracking on success
                    failedJobCounts.delete(job.name + ':' + (job.id ?? ''))
                }
                catch (err) {
                    const durationMs = Date.now() - startTime
                    log.error({ jobName: job.name, jobId: job.id, durationMs, error: err instanceof Error ? err.message : String(err) }, 'System job failed')
                    throw err // Let BullMQ handle the retry with its backoff
                }
            },
            {
                connection: await redisConnections.create(),
                concurrency: 10,
                lockDuration: 120_000, // 2 minutes before a job is considered stalled
                stalledInterval: 30_000, // Check for stalled jobs every 30s
            },
        )

        systemJobWorker.on('error', (err) => {
            log.error({ error: err }, 'SystemJob worker error')
        })

        systemJobWorker.on('closed', () => {
            log.error('SystemJob worker closed unexpectedly — attempting restart')
            // Try to restart the worker
            setTimeout(async () => {
                try {
                    if (!systemJobWorker.isRunning()) {
                        log.info('Attempting to restart system job worker')
                        await systemJobWorker.run()
                    }
                }
                catch (restartErr) {
                    log.error({ error: restartErr }, 'Failed to restart system job worker')
                }
            }, 5000)
        })

        systemJobWorker.on('stalled', (jobId) => {
            log.warn({ jobId }, 'SystemJob worker detected stalled job')
        })

        systemJobWorker.on('failed', (job, err) => {
            log.warn({
                jobName: job?.name,
                jobId: job?.id,
                attemptsMade: job?.attemptsMade,
                maxAttempts: job?.opts?.attempts,
                error: err.message,
            }, 'System job failed — BullMQ will retry if attempts remain')
        })

        await Promise.all([
            systemJobsQueue.waitUntilReady(),
            systemJobWorker.waitUntilReady(),
        ])

        log.info({ concurrency: 10, queueName: SYSTEM_JOB_QUEUE, environment: envSuffix }, 'System job worker started and ready')

        // Periodic health check and queue cleanup
        workerHealthCheckInterval = setInterval(async () => {
            try {
                const isRunning = systemJobWorker.isRunning()
                const waitCount = await systemJobsQueue.getWaitingCount()
                const activeCount = await systemJobsQueue.getActiveCount()
                const failedCount = await systemJobsQueue.getFailedCount()
                const delayedCount = await systemJobsQueue.getDelayedCount()

                if (!isRunning) {
                    log.error({ waitCount, activeCount, failedCount, delayedCount }, 'SystemJob worker is NOT running')
                }
                else if (failedCount > 50 || delayedCount > 50) {
                    log.warn({ waitCount, activeCount, failedCount, delayedCount }, 'SystemJob queue has excessive failed/delayed jobs — cleaning')
                    if (failedCount > 50) {
                        await systemJobsQueue.clean(FIVE_MINUTES, 200, 'failed')
                    }
                    if (delayedCount > 50) {
                        await systemJobsQueue.clean(FIVE_MINUTES, 200, 'delayed')
                    }
                }
            }
            catch (err) {
                log.error({ error: err }, 'SystemJob health check failed')
            }
        }, 60_000)

        const { error } = await tryCatch(async () => removeDeprecatedJobs())
        if (!isNil(error)) {
            log.error({ error }, 'Error removing deprecated jobs')
        }
    },

    isWorkerRunning(): boolean {
        return !isNil(systemJobWorker) && systemJobWorker.isRunning()
    },

    async upsertJob({ job, schedule, customConfig }): Promise<void> {
        log.debug({ name: 'SystemJob#upsertJob', jobName: job.name }, 'Upserting job')
        const existingJob = await getJobByNameAndJobId(job.name, job.jobId)

        const patternChanged = !isNil(existingJob) && schedule.type === 'repeated' ? schedule.cron !== existingJob.opts.repeat?.pattern : false

        if (patternChanged && !isNil(existingJob) && !isNil(existingJob.opts.repeat) && !isNil(existingJob.name)) {
            log.info({ name: 'SystemJob#upsertJob', jobName: job.name }, 'Pattern changed, removing job from queue')
            await systemJobsQueue.removeRepeatable(existingJob.name as SystemJobName, existingJob.opts.repeat)
        }

        // Rate-limited retry for failed jobs — prevent infinite retry loops
        if (!isNil(existingJob) && await existingJob.isFailed()) {
            const trackingKey = job.name + ':' + (job.jobId ?? 'default')
            const tracking = failedJobCounts.get(trackingKey) ?? { count: 0, lastFailed: 0 }
            const timeSinceLastRetry = Date.now() - tracking.lastFailed

            if (tracking.count >= MAX_MANUAL_RETRIES) {
                log.warn({
                    jobName: job.name,
                    failCount: tracking.count,
                    maxRetries: MAX_MANUAL_RETRIES,
                }, 'Job exceeded max manual retries — removing from queue (dead letter)')
                await existingJob.remove()
                failedJobCounts.delete(trackingKey)
                return
            }

            if (timeSinceLastRetry < RETRY_COOLDOWN_MS) {
                log.debug({
                    jobName: job.name,
                    cooldownRemaining: RETRY_COOLDOWN_MS - timeSinceLastRetry,
                }, 'Job in retry cooldown — skipping')
                return
            }

            tracking.count++
            tracking.lastFailed = Date.now()
            failedJobCounts.set(trackingKey, tracking)
            log.info({ name: 'SystemJob#upsertJob', jobName: job.name, retryCount: tracking.count }, 'Retrying failed job (rate-limited)')
            await existingJob.retry()
            return
        }

        // For one-time jobs, always add — don't skip just because a completed job exists
        // with the same ID. The previous execution is done; this is a new request.
        if (isNil(existingJob) || patternChanged || schedule.type === 'one-time') {
            // Remove completed job with same ID to avoid BullMQ dedup
            if (!isNil(existingJob) && schedule.type === 'one-time') {
                try { await existingJob.remove() } catch { /* already removed */ }
            }
            log.info({ name: 'SystemJob#upsertJob', jobName: job.name }, 'Adding job to queue')
            const jobOptions = configureJobOptions({ schedule, jobId: job.jobId, customConfig })
            await systemJobsQueue.add(job.name, job.data, jobOptions)
            return
        }
    },

    async getJob<T extends SystemJobName>(jobId: string) {
        return await systemJobsQueue.getJob(jobId) as Job<SystemJobData<T>> | undefined
    },

    async close(): Promise<void> {
        if (!isNil(workerHealthCheckInterval)) {
            clearInterval(workerHealthCheckInterval)
        }
        if (isNil(systemJobsQueue)) {
            return
        }

        await Promise.all([
            systemJobWorker.close(),
            systemJobsQueue.close(),
        ])
    },
})

async function removeDeprecatedJobs(): Promise<void> {
    const deprecatedJobs = [
        'trigger-data-cleaner',
        'logs-cleanup-trigger',
        'usage-report',
        'archive-old-issues',
        'platform-usage-report',
        'hard-delete-project',
        'seven-days-in-trial',
        'issue-reminder',
    ]
    const allSystemJobs = await systemJobsQueue.getJobSchedulers()
    const deprecatedJobsFromQueue = allSystemJobs.filter(f => !isNil(f) && !isNil(f.id) && !isNil(f.name) && (deprecatedJobs.includes(f.name) || deprecatedJobs.some(d => f.name.startsWith(d))))
    for (const job of deprecatedJobsFromQueue) {
        await systemJobsQueue.removeJobScheduler(job.id ?? job.key)
    }
    const oneTimeJobs = await systemJobsQueue.getJobs()
    const oneTimeJobsFromQueue = oneTimeJobs.filter(f => !isNil(f) && !isNil(f.id) && !isNil(f.name) && (deprecatedJobs.includes(f.name) || deprecatedJobs.some(d => f.name.startsWith(d))))
    for (const job of oneTimeJobsFromQueue) {
        assertNotNullOrUndefined(job.id, 'Job id is required')
        await job.remove()
    }
}

const configureJobOptions = ({ schedule, jobId, customConfig }: { schedule: JobSchedule, jobId?: string, customConfig?: JobsOptions }): JobsOptions => {
    const config: JobsOptions = customConfig ?? {}

    switch (schedule.type) {
        case 'one-time': {
            const now = apDayjs()
            const delayMs = schedule.date.diff(now, 'milliseconds')
            // Only set delay if the job is actually scheduled for the future.
            // A delay of 0 or negative causes BullMQ to put the job in the
            // "delayed" set instead of "waiting", which can prevent execution.
            if (delayMs > 0) {
                config.delay = delayMs
            }
            break
        }
        case 'repeated': {
            config.repeat = {
                pattern: schedule.cron,
                tz: schedule.timezone ?? 'UTC',
            }
            break
        }
    }

    return {
        ...config,
        ...spreadIfDefined('jobId', jobId),
    }
}

const getJobByNameAndJobId = async (name: string, jobId?: string): Promise<Job | undefined> => {
    const allSystemJobs = await systemJobsQueue.getJobs()
    return allSystemJobs.find(job => {
        if (isNil(job)) {
            return false
        }
        if (!isNil(jobId)) {
            return job.name === name && job.id === jobId
        }
        return job.name === name
    })
}
