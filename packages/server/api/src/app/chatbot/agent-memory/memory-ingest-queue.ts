import { AppSystemProp } from '@activepieces/server-shared'
import { CreateMemoryItemRequest } from '@activepieces/shared'
import { Queue, Worker } from 'bullmq'
import { FastifyBaseLogger } from 'fastify'
import { redisConnections } from '../../database/redis-connections'
import { system } from '../../helper/system/system'
import { agentMemoryService } from './agent-memory-item-service'
import { observeThroughEngine } from './observe-through-engine'

/**
 * Dedicated, high-throughput ingest queue that decouples memory writes from
 * the request path.
 *
 * WHY a separate queue (not the shared SYSTEM_JOB_QUEUE): `systemJobsSchedule`
 * is tuned for a handful of scheduled/recurring jobs — its `upsertJob` scans
 * every job in the queue (`getJobs()`) on each enqueue, which is O(N) and
 * would collapse under ingest volume while bloating the queue that
 * prediction/behavior jobs depend on. This queue uses direct `addBulk`
 * (O(1) per job) and its own worker + concurrency, so a corpus seed of
 * hundreds of thousands of items can be absorbed without touching the
 * system-job machinery.
 *
 * WHAT it buys us:
 *  - the API returns immediately after enqueue (durable in Redis), so bulk
 *    ingest APPEARS instant to the caller;
 *  - jobs are retried with backoff until the engine confirms the save, so no
 *    data is lost when the engine/OpenSearch is momentarily saturated (the
 *    queue is the buffer);
 *  - total write concurrency against the engine is bounded by
 *    (worker replicas × concurrency) — a hard ceiling instead of an N-wide
 *    request-path firehose, which is what previously DoS'd the engine.
 *
 * The producer (enqueue) is initialised in every pod; the consumer (worker)
 * only runs where `AP_MEMORY_INGEST_WORKER_ENABLED=true` (the memory-predict
 * worker tier), keeping ingest drain off the API-serving pods.
 */

/** Verbatim single-item write (the original job type). Stored as-is via
 * create(). `kind` is optional so jobs enqueued before the observe variant
 * existed still deserialize as a create. */
export type MemoryIngestCreateJob = {
    kind?: 'create'
    /** Stable id generated at enqueue time so a retry is idempotent in Postgres
     * (the row upserts by this id) instead of minting a duplicate each attempt. */
    id: string
    projectId: string
    platformId: string
    request: CreateMemoryItemRequest
}

/** Raw-text observe: hand the engine the whole turn and let it extract what's
 * worth keeping, off the request path. No stable id needed — the engine's
 * observe dedupes/budgets, so a retry re-observing the same text is a no-op. */
export type MemoryIngestObserveJob = {
    kind: 'observe'
    projectId: string
    platformId: string
    text: string
    role?: string
    userId?: string
    agentId?: string
    sessionId?: string
    occurredAt?: string
    /** WHO the observation is about. Carried on the job so an async write is
     * attributed identically to the same write done synchronously. */
    subject?: { kind: string, externalId: string }
    /** WHAT KIND of activity it is, carried for exactly the same reason as
     * `subject` — and it matters more here, not less: derived prediction
     * targets match an event type exactly, so an async write that lost it
     * would be invisible to the very targets it should feed. */
    activityType?: string
}

export type MemoryIngestJobData = MemoryIngestCreateJob | MemoryIngestObserveJob

const envSuffix = system.get(AppSystemProp.ENVIRONMENT) ?? 'prod'
const queuePrefix = process.env.AP_QUEUE_PREFIX
const MEMORY_INGEST_QUEUE = queuePrefix
    ? `${queuePrefix}-memory-ingest-queue-${envSuffix}`
    : `memory-ingest-queue-${envSuffix}`

const THIRTY_SECONDS = 30_000
const ONE_HOUR_SECONDS = 3600
const ONE_DAY_SECONDS = 24 * 3600

const workerEnabled = (): boolean => process.env.AP_MEMORY_INGEST_WORKER_ENABLED === 'true'
const ingestConcurrency = (): number => {
    const n = Number(process.env.AP_MEMORY_INGEST_CONCURRENCY ?? 6)
    return Number.isFinite(n) && n > 0 ? n : 6
}
/** How many items to hand to `addBulk` per call — batches the Redis round-trips
 * when enqueueing a large corpus without changing per-item retry granularity. */
const ADD_BULK_CHUNK = 500

let ingestQueue: Queue<MemoryIngestJobData> | undefined
let ingestWorker: Worker<MemoryIngestJobData> | undefined

export const memoryIngestQueue = {
    /** Initialise the producer everywhere; start the consumer only on the
     * worker tier. Idempotent — safe to call once at boot. */
    async init(log: FastifyBaseLogger): Promise<void> {
        if (ingestQueue) {
            return
        }
        ingestQueue = new Queue<MemoryIngestJobData>(MEMORY_INGEST_QUEUE, {
            connection: await redisConnections.create(),
            defaultJobOptions: {
                attempts: 8,
                backoff: { type: 'exponential', delay: THIRTY_SECONDS },
                // Drain fast and free Redis memory: a corpus seed produces
                // hundreds of thousands of jobs, so we do not retain completed
                // ones. Failures are kept (bounded) for dead-letter inspection.
                removeOnComplete: { age: ONE_HOUR_SECONDS, count: 1000 },
                removeOnFail: { age: ONE_DAY_SECONDS, count: 5000 },
            },
        })
        await ingestQueue.waitUntilReady()

        if (!workerEnabled()) {
            log.info({ queue: MEMORY_INGEST_QUEUE }, 'memory-ingest: producer ready (worker disabled on this tier)')
            return
        }

        const concurrency = ingestConcurrency()
        ingestWorker = new Worker<MemoryIngestJobData>(
            MEMORY_INGEST_QUEUE,
            async (job) => {
                if (job.data.kind === 'observe') {
                    const { projectId, platformId, text, role, userId, agentId, sessionId, occurredAt, subject, activityType } = job.data
                    // Raw text → engine Observe pipeline (extract → dedupe →
                    // budget), off the request path. The engine is idempotent on
                    // re-observed text, so a BullMQ retry is a no-op rather than a
                    // duplicate. A throw here lets BullMQ retry with backoff.
                    // `subject` rides the job: an async observe that dropped it
                    // would be attributed differently from the identical
                    // synchronous write, which is the kind of divergence nobody
                    // notices until the numbers disagree.
                    await observeThroughEngine(log, { projectId, platformId, text, role, userId, agentId, sessionId, occurredAt, subject, activityType })
                    return
                }
                const { id, projectId, platformId, request } = job.data
                // Reuses the exact create() path (quota, metering, impact
                // classification, gRPC durable write) — just off the request
                // path. Passing the stable id makes the Postgres write
                // idempotent across retries. A throw here lets BullMQ retry
                // with backoff instead of losing the item.
                await agentMemoryService(log).create({ id, projectId, platformId, request })
            },
            {
                connection: await redisConnections.create(),
                concurrency,
                // A slow OpenSearch write can hold a job a while; give it room
                // before BullMQ considers it stalled.
                lockDuration: 120_000,
                stalledInterval: 30_000,
            },
        )

        ingestWorker.on('failed', (job, err) => {
            log.warn({
                jobId: job?.id,
                attemptsMade: job?.attemptsMade,
                maxAttempts: job?.opts?.attempts,
                error: err.message,
            }, 'memory-ingest: job failed — BullMQ will retry if attempts remain')
        })
        ingestWorker.on('error', (err) => {
            log.error({ error: err }, 'memory-ingest: worker error')
        })

        await ingestWorker.waitUntilReady()
        log.info({ queue: MEMORY_INGEST_QUEUE, concurrency }, 'memory-ingest: worker started and draining')
    },

    /** Enqueue one raw-text observe. Returns once the job is durably in Redis;
     * the worker tier runs extraction off the request path. The engine dedupes,
     * so at-least-once delivery is safe. */
    async enqueueObserve(job: Omit<MemoryIngestObserveJob, 'kind'>): Promise<void> {
        if (!ingestQueue) {
            throw new Error('memory-ingest queue not initialised')
        }
        await ingestQueue.add('observe', { kind: 'observe', ...job })
    },

    /** Enqueue N items. Returns immediately once they are durably in Redis. */
    async enqueue(jobs: MemoryIngestJobData[]): Promise<number> {
        if (!ingestQueue) {
            throw new Error('memory-ingest queue not initialised')
        }
        for (let i = 0; i < jobs.length; i += ADD_BULK_CHUNK) {
            const slice = jobs.slice(i, i + ADD_BULK_CHUNK)
            await ingestQueue.addBulk(
                slice.map((data) => ({ name: 'ingest', data })),
            )
        }
        return jobs.length
    },

    /** Queue depth snapshot — for monitoring drain progress. */
    async stats(): Promise<{ waiting: number, active: number, completed: number, failed: number, delayed: number }> {
        if (!ingestQueue) {
            throw new Error('memory-ingest queue not initialised')
        }
        const counts = await ingestQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed')
        return {
            waiting: counts.waiting ?? 0,
            active: counts.active ?? 0,
            completed: counts.completed ?? 0,
            failed: counts.failed ?? 0,
            delayed: counts.delayed ?? 0,
        }
    },

    async close(): Promise<void> {
        await ingestWorker?.close()
        await ingestQueue?.close()
        ingestWorker = undefined
        ingestQueue = undefined
    },
}
