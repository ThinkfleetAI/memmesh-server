import { AIProviderName } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { aiProviderService } from '../../ai/ai-provider-service'
import { databaseConnection } from '../../database/database-connection'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobHandlers } from '../../helper/system-jobs/job-handlers'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { embeddingService } from '../../knowledge-base/embedding.service'
import { memoryClient } from '../../memory-client'
import {
    isMemoryExtractionEnabled,
    isMemoryExtractionEnabledForProject,
    memoryGraphService,
} from './memory-graph-service'
import { MemoryFeature, MemoryPrivilege } from './billing/memory-entitlements'
import { backfillKgFactIndex, KG_FACT_GENERATOR, kgFactIndexEnabled } from './kg-fact-index'
import { writeSessionExtractions } from './session-extraction-writer'
import { memorySettingsService } from '../../memory-settings/memory-settings.service'
import { memoryExportService } from './memory-export-service'
import { memoryQuotaService } from './billing/memory-quota.service'

/**
 * Memory housekeeping system jobs.
 *
 * Currently registers ONE recurring job:
 *   - `memory-audit-retention` (daily): deletes memory_audit_event rows
 *     older than AP_MEMORY_AUDIT_RETENTION_DAYS (default 90).
 *
 * Future jobs can land here too — consolidator-tick, block-compaction-tick,
 * etc. Anything cron-shaped that operates on memory tables.
 *
 * Why a separate module: the audit log is append-only and the table
 * grows unbounded without retention. At even modest read volume the
 * table hits 10M+ rows in months. Without this job nothing prunes it.
 */
export const memoryHousekeepingModule: FastifyPluginAsyncTypebox = async (app) => {
    const retentionDays = Math.max(1, Number(process.env.AP_MEMORY_AUDIT_RETENTION_DAYS ?? 90))

    // ─── Bulk memory export ──────────────────────────────────────────
    //
    // One-shot job enqueued by the Exports UI. Pages the project's memory
    // items, serializes + gzips them into the file store, and records the
    // artifact ref on the memory_export row. Runs under the extended job
    // timeout (see system-job.ts). Idempotent per exportId: a retry just
    // re-runs the same export row.
    systemJobHandlers.registerJobHandler(SystemJobName.MEMORY_EXPORT_RUN, async (data) => {
        const { exportId, projectId, platformId } = data
        await memoryExportService(app.log).run(exportId, projectId, platformId)
    })

    // ─── Async embedding backfill ────────────────────────────────────
    //
    // Runs only when AP_MEMORY_ASYNC_EMBEDDING=true. The create() write
    // path enqueues one of these per memory; the worker generates the
    // embedding and UPDATEs the row. Failure is logged and does not
    // retry — the row is still useful (text search works); a future
    // sweep could re-enqueue rows whose embedding column is still NULL
    // after some grace period if needed.
    systemJobHandlers.registerJobHandler(SystemJobName.MEMORY_EMBEDDING_BACKFILL, async (data) => {
        const { memoryItemId, platformId } = data
        const log = app.log
        const ds = databaseConnection()

        try {
            const rows = await ds.query(
                `SELECT "id", "content", "embedding" FROM "clawdbot_memory_item" WHERE "id" = $1`,
                [memoryItemId],
            ) as Array<{ id: string, content: string, embedding: unknown }>

            if (rows.length === 0) {
                log.debug({ memoryItemId }, 'embedding-backfill: memory item no longer exists, skipping')
                return
            }
            if (rows[0].embedding) {
                log.debug({ memoryItemId }, 'embedding-backfill: row already has embedding, skipping')
                return
            }

            const text = rows[0].content
            let embedding: number[] | null = null

            try {
                const providers = await aiProviderService(log).listProviders(platformId)
                const embeddingProvider = providers.find((p) =>
                    p.config && typeof p.config === 'object' && 'embeddingModel' in (p.config as Record<string, unknown>),
                )

                if (embeddingProvider) {
                    const config = embeddingProvider.config as Record<string, unknown>
                    const [vec] = await embeddingService(log).generateEmbeddings({
                        platformId,
                        provider: embeddingProvider.provider as AIProviderName,
                        model: (config.embeddingModel as string) ?? 'text-embedding-3-small',
                        texts: [text],
                    })
                    embedding = vec
                }
                else {
                    const [vec] = await embeddingService(log).generateEmbeddings({
                        platformId,
                        provider: 'openai' as AIProviderName,
                        model: 'text-embedding-3-small',
                        texts: [text],
                    })
                    embedding = vec
                }
            }
            catch (embedErr) {
                log.warn({ err: embedErr, memoryItemId }, 'embedding-backfill: failed to generate embedding')
                return
            }

            if (!embedding) return

            const embeddingStr = `[${embedding.join(',')}]`
            await ds.query(
                `UPDATE "clawdbot_memory_item" SET "embedding" = $1::vector, "updated" = now() WHERE "id" = $2`,
                [embeddingStr, memoryItemId],
            )
            log.debug({ memoryItemId }, 'embedding-backfill: completed')
        }
        catch (err) {
            log.warn({ err, memoryItemId }, 'embedding-backfill: unexpected failure (will not retry)')
        }
    })

    // ─── Typed-attribute ingest ──────────────────────────────────────
    //
    // Drains a batch of typed observations off the queue and hands them to
    // the engine, which validates each row against the attribute registry,
    // stores accepted/quarantined rows, and folds accepted numeric values
    // into per-subject accumulators (exactly-once, concurrency-safe). Keeps
    // high-volume structured-data ingest off the synchronous request path.
    systemJobHandlers.registerJobHandler(
        SystemJobName.MEMORY_TYPED_OBSERVATION_INGEST,
        async (data) => {
            const log = app.log
            const { platformId, projectId, observations } = data
            try {
                const report = await memoryClient.saveTypedObservations(
                    {
                        platformId,
                        projectId,
                        observations: observations.map((o) => ({
                            id: o.id ?? '',
                            platformId,
                            projectId,
                            attributeKey: o.attributeKey,
                            subjectKind: o.subjectKind,
                            subjectExternalId: o.subjectExternalId,
                            valueNumeric: o.valueNumeric,
                            valueText: o.valueText,
                            valueBool: o.valueBool,
                            valueTs: o.valueTs,
                            observedAt: o.observedAt,
                            source: o.source,
                            trust: o.trust,
                            qualityScore: undefined,
                            status: undefined,
                        })),
                    },
                    { platformId, projectId },
                )
                log.info(
                    {
                        platformId,
                        projectId,
                        accepted: report.accepted,
                        quarantined: report.quarantined,
                        duplicates: report.duplicates,
                    },
                    'typed-observation-ingest: batch applied',
                )
            }
            catch (err) {
                log.warn({ err, platformId, projectId }, 'typed-observation-ingest: batch failed')
                throw err
            }
        },
    )

    systemJobHandlers.registerJobHandler(SystemJobName.MEMORY_AUDIT_RETENTION, async () => {
        const log = app.log
        const ds = databaseConnection()
        const quota = memoryQuotaService(log)

        try {
            // Per-platform retention: each platform's audit_retention.retention_days
            // entitlement dictates its prune window. Falls back to the env-default
            // (`AP_MEMORY_AUDIT_RETENTION_DAYS`) when Lago doesn't attach the
            // feature for that platform.
            const platforms = await ds.query(
                `SELECT DISTINCT "platformId" FROM "memory_audit_event"
                 WHERE "platformId" IS NOT NULL`,
            ) as Array<{ platformId: string }>

            let totalDeleted = 0
            for (const { platformId } of platforms) {
                const entitled = await quota.getLimit(
                    platformId,
                    MemoryFeature.AUDIT_RETENTION,
                    MemoryPrivilege.RETENTION_DAYS,
                )
                const platformRetention = entitled ?? retentionDays
                const result = await ds.query(
                    `DELETE FROM "memory_audit_event"
                     WHERE "id" IN (
                         SELECT "id" FROM "memory_audit_event"
                         WHERE "platformId" = $1
                           AND "created" < now() - ($2::int || ' days')::interval
                         LIMIT 100000
                     )`,
                    [platformId, platformRetention],
                ) as [unknown[], number] | { rowCount?: number }
                const deleted = Array.isArray(result) ? result[1] : (result.rowCount ?? 0)
                if (deleted > 0) {
                    log.info(
                        { deleted, platformId, retentionDays: platformRetention },
                        'memory-audit-retention: pruned per-platform',
                    )
                    totalDeleted += deleted
                }
            }

            // Catch-all sweep for legacy rows with NULL platformId — use the
            // env-default retention. Without this, rows pre-dating the
            // per-platform column would never prune.
            const legacy = await ds.query(
                `DELETE FROM "memory_audit_event"
                 WHERE "id" IN (
                     SELECT "id" FROM "memory_audit_event"
                     WHERE "platformId" IS NULL
                       AND "created" < now() - ($1::int || ' days')::interval
                     LIMIT 100000
                 )`,
                [retentionDays],
            ) as [unknown[], number] | { rowCount?: number }
            const legacyDeleted = Array.isArray(legacy) ? legacy[1] : (legacy.rowCount ?? 0)
            totalDeleted += legacyDeleted

            if (totalDeleted > 0) {
                log.info({ totalDeleted }, 'memory-audit-retention: sweep complete')
            }
        }
        catch (err) {
            log.warn({ err }, 'memory-audit-retention: failed (will retry on next schedule)')
        }
    })

    // ─── Knowledge-graph extraction sweeper ──────────────────────────
    //
    // Belt + suspenders for the fire-and-forget extraction hook in
    // agentMemoryService.create(). Catches memories that didn't get
    // extracted because of a transient LLM failure, an extraction-disabled
    // window during deploys, or anything else that slipped through. Runs
    // every 15 min; the underlying SQL is idempotent (NOT EXISTS check on
    // memory_edge.sourceMemoryId), so re-firing on already-processed
    // memories is a no-op.
    //
    // Per-project sweep cap (default 50 memories per project per run) keeps
    // worst-case cost bounded — 50 memories × ~$0.002 ≈ $0.10 per project
    // per sweep, even when the backlog is huge.
    systemJobHandlers.registerJobHandler(SystemJobName.MEMORY_GRAPH_BACKFILL_SWEEP, async () => {
        const log = app.log
        if (!isMemoryExtractionEnabled()) {
            log.debug('memory-graph-backfill-sweep: platform extraction disabled, nothing to do')
            return
        }
        const perProjectCap = Math.max(1, Number(process.env.AP_MEMORY_GRAPH_SWEEP_PER_PROJECT_LIMIT ?? 25))
        // Wall-clock budget: finish comfortably inside the 60s system-job
        // timeout so a slow cycle NEVER times out and triggers BullMQ's
        // retry storm (a timed-out sweep was retried 3×, running the job at
        // ~3× its intended cadence). The backlog is idempotent forward
        // progress — whatever we don't reach this cycle, the next 15-min
        // run continues.
        const sweepBudgetMs = Math.max(10_000, Number(process.env.AP_MEMORY_GRAPH_SWEEP_BUDGET_MS ?? 45_000))
        const sweepStarted = Date.now()
        const ds = databaseConnection()

        try {
            // Enumerate (platform, project) pairs that still have memories
            // without edges sourced from them. One row per pair so we don't
            // scan unaffected projects.
            const projectsWithBacklog = await ds.query(
                `SELECT DISTINCT m."platformId", m."projectId"
                 FROM "clawdbot_memory_item" m
                 WHERE length(m."content") >= 8
                   AND NOT EXISTS (
                       SELECT 1 FROM "memory_edge" e WHERE e."sourceMemoryId" = m."id"
                   )
                 LIMIT 200`,
            ) as Array<{ platformId: string, projectId: string | null }>

            if (projectsWithBacklog.length === 0) {
                log.debug('memory-graph-backfill-sweep: no backlog')
                return
            }

            let totalProcessed = 0
            let totalEntities = 0
            let totalEdges = 0
            let totalFailed = 0
            let totalSkippedByOptOut = 0

            let budgetReached = false
            for (const p of projectsWithBacklog) {
                // Stop before we risk overrunning the job timeout; the rest
                // of the backlog is picked up on the next scheduled cycle.
                if (Date.now() - sweepStarted > sweepBudgetMs) {
                    budgetReached = true
                    break
                }
                // Respect the per-project opt-out.
                if (!(await isMemoryExtractionEnabledForProject(p.projectId))) {
                    totalSkippedByOptOut++
                    continue
                }
                try {
                    const result = await memoryGraphService(log).backfillExtraction({
                        platformId: p.platformId,
                        projectId: p.projectId,
                        limit: perProjectCap,
                    })
                    totalProcessed += result.processed
                    totalEntities += result.entitiesCreated
                    totalEdges += result.edgesCreated
                    totalFailed += result.failed
                    if (result.processed > 0) {
                        log.info({
                            platformId: p.platformId,
                            projectId: p.projectId,
                            processed: result.processed,
                            succeeded: result.succeeded,
                            failed: result.failed,
                            entitiesCreated: result.entitiesCreated,
                            edgesCreated: result.edgesCreated,
                            remaining: result.remaining,
                        }, 'memory-graph-backfill-sweep: project processed')
                    }
                }
                catch (err) {
                    log.warn({ err, platformId: p.platformId, projectId: p.projectId },
                        'memory-graph-backfill-sweep: project failed (will retry on next sweep)')
                }
            }

            log.info({
                projectsTouched: projectsWithBacklog.length - totalSkippedByOptOut,
                projectsSkipped: totalSkippedByOptOut,
                processed: totalProcessed,
                failed: totalFailed,
                entitiesCreated: totalEntities,
                edgesCreated: totalEdges,
                budgetReached,
                elapsedMs: Date.now() - sweepStarted,
            }, 'memory-graph-backfill-sweep: cycle complete')
        }
        catch (err) {
            log.warn({ err }, 'memory-graph-backfill-sweep: cycle aborted')
        }
    })

    // ─── Episodic→semantic consolidation (PPA-32-aligned) ────────────
    //
    // Nightly sleep-time pass. For each active project, runs the existing
    // consolidator's dedup + forgetting-curve decay (runAll). Both passes
    // are idempotent and safe to re-fire: dedup supersedes via validTo
    // (a no-op once a row is already superseded), decay clamps importance
    // at a floor. Gated behind AP_MEMORY_CONSOLIDATION_ENABLED (default
    // OFF) so it can't surprise prod until explicitly turned on.
    //
    // TODO(neuro-symbolic): LLM episodic→semantic promotion (PPA-32) — the
    // deductive consolidate() step (raw episodic memories → durable
    // semantic OBSERVATION items) slots in here, after dedup+decay, once
    // the held mechanisms are cleared for release. It already exists on
    // memoryConsolidatorService but is intentionally NOT wired into the
    // scheduled pass yet.
    systemJobHandlers.registerJobHandler(SystemJobName.CONSOLIDATE_MEMORIES, async () => {
        const log = app.log
        if (process.env.AP_MEMORY_CONSOLIDATION_ENABLED !== 'true') {
            log.debug('consolidate-memories: AP_MEMORY_CONSOLIDATION_ENABLED not set, skipping')
            return
        }
        const ds = databaseConnection()
        const { memoryConsolidatorService } = await import('./memory-consolidator-service')

        try {
            // Enumerate active (platform, project) pairs that actually hold
            // confirmed memories — skip empty/inactive projects so the pass
            // cost scales with real data, not the project table size.
            const projects = await ds.query(
                `SELECT DISTINCT "platformId", "projectId"
                 FROM "clawdbot_memory_item"
                 WHERE "projectId" IS NOT NULL
                   AND "status" = 'confirmed'`,
            ) as Array<{ platformId: string, projectId: string }>

            if (projects.length === 0) {
                log.debug('consolidate-memories: no active projects, nothing to do')
                return
            }

            let projectsProcessed = 0
            let totalSuperseded = 0
            let totalDecayed = 0
            let totalMerged = 0
            let totalAbstained = 0
            let totalReconfidenced = 0
            for (const p of projects) {
                try {
                    const result = await memoryConsolidatorService(log).runAll({
                        platformId: p.platformId,
                        projectId: p.projectId,
                    })
                    projectsProcessed++
                    totalSuperseded += result.dedup.supersededCount + result.merge.memoriesSuperseded
                    totalDecayed += result.decay.rowsDecayed
                    totalMerged += result.merge.clustersMerged
                    totalAbstained += result.merge.clustersAbstained
                    totalReconfidenced += result.confidence.rowsChanged
                }
                catch (err) {
                    log.warn(
                        { err, platformId: p.platformId, projectId: p.projectId },
                        'consolidate-memories: project failed (will retry on next schedule)',
                    )
                }
            }

            log.info(
                {
                    projectsProcessed, totalSuperseded, totalDecayed,
                    // Abstentions are reported alongside merges deliberately: a
                    // pass that merged 2 clusters and declined 40 is a pass that
                    // is not working, and it looks identical to a healthy one if
                    // only the successes are counted.
                    totalMerged, totalAbstained, totalReconfidenced,
                },
                'consolidate-memories: nightly pass complete',
            )
        }
        catch (err) {
            log.warn({ err }, 'consolidate-memories: cycle aborted')
        }
    })

    // ─── Auto-learned specialized brains (issue #181) ────────────────
    //
    // Per opted-in project (memorySettings.autoBrain.enabled), induce reasoning
    // memories from the project's own stored memories and create/update ONE
    // DRAFT brain from them. Never auto-publishes — the brain is the human
    // review surface. Idempotent: buildForProject skips the paid LLM pass when a
    // fresh batch already exists and only refreshes the brain card.
    //
    // Double-gated OFF: the whole job no-ops unless AP_MEMORY_AUTO_BRAIN_ENABLED
    // === 'true' (mirrors the license-reconcile + consolidation gates), AND a
    // project must additionally opt in. Registering the schedule
    // unconditionally is safe because the handler bails before touching
    // anything.
    systemJobHandlers.registerJobHandler(SystemJobName.MEMORY_AUTO_BRAIN_TICK, async () => {
        const log = app.log
        if (process.env.AP_MEMORY_AUTO_BRAIN_ENABLED !== 'true') {
            log.debug('memory-auto-brain-tick: AP_MEMORY_AUTO_BRAIN_ENABLED not set, skipping')
            return
        }
        const ds = databaseConnection()
        const { autoBrainService } = await import('./auto-brain-service')

        try {
            // Only projects that explicitly opted in via
            // project.metadata.memorySettings.autoBrain.enabled === true.
            const projects = await ds.query(
                `SELECT "id" AS "projectId", "platformId"
                 FROM "project"
                 WHERE "metadata" -> 'memorySettings' -> 'autoBrain' ->> 'enabled' = 'true'`,
            ) as Array<{ projectId: string, platformId: string }>

            if (projects.length === 0) {
                log.debug('memory-auto-brain-tick: no opted-in projects, nothing to do')
                return
            }

            let built = 0
            let induced = 0
            let failed = 0
            for (const p of projects) {
                try {
                    const result = await autoBrainService(log).buildForProject({
                        projectId: p.projectId,
                        platformId: p.platformId,
                    })
                    built++
                    induced += result.induced.total
                }
                catch (err) {
                    failed++
                    log.warn(
                        { err, platformId: p.platformId, projectId: p.projectId },
                        'memory-auto-brain-tick: project failed (will retry on next tick)',
                    )
                }
            }

            log.info(
                { projectsOptedIn: projects.length, built, inducedItems: induced, failed },
                'memory-auto-brain-tick: cycle complete (DRAFT brains only, never published)',
            )
        }
        catch (err) {
            log.warn({ err }, 'memory-auto-brain-tick: cycle aborted')
        }
    })

    /**
     * Render NEW graph edges into the semantic index.
     *
     * Until now `backfillKgFactIndex` was reachable only from an admin
     * endpoint, so an edge written today stayed invisible to search forever:
     * the fact arm reads `memory_query_index` and nothing but a hand-run
     * backfill ever wrote to it. Every customer's graph silently drifted out of
     * date the moment someone stopped running backfills by hand.
     *
     * INCREMENTAL, never rebuild. A rebuild on a schedule would delete the
     * working index every cycle and re-embed the whole corpus for nothing.
     */
    systemJobHandlers.registerJobHandler(SystemJobName.MEMORY_KG_FACT_INDEX_SWEEP, async () => {
        const log = app.log
        if (!kgFactIndexEnabled()) {
            log.debug('kg-fact-index-sweep: arm disabled, nothing to do')
            return
        }
        // Same wall-clock discipline as the graph sweep: finish inside the 60s
        // system-job timeout so a slow cycle never times out and gets retried
        // at 3x cadence. Unreached work is picked up next cycle.
        const budgetMs = Math.max(10_000, Number(process.env.AP_MEMORY_KG_FACT_SWEEP_BUDGET_MS ?? 45_000))
        const pageSize = Math.max(1, Number(process.env.AP_MEMORY_KG_FACT_SWEEP_PAGE ?? 200))
        const started = Date.now()
        const ds = databaseConnection()
        try {
            // One row per (platform, project) that has an edge whose rendered
            // fact is not yet indexed. Bounded so an unaffected estate is not
            // scanned every 15 minutes.
            const pending = await ds.query(
                `SELECT DISTINCT m."platformId", m."projectId"
                   FROM "memory_edge" e
                   JOIN "clawdbot_memory_item" m ON m."id" = e."sourceMemoryId"
                  WHERE e."objectId" IS NOT NULL
                    AND (e."validTo" IS NULL OR e."validTo" > now())
                    -- Must mirror the renderer's own exclusions. A project whose
                    -- only unindexed edges are ones the renderer skips would
                    -- otherwise be reported as pending forever, and the sweep
                    -- would burn its whole budget every 20 minutes re-scanning
                    -- work it is never going to do.
                    AND (e."metadata"->>'source' IS NULL
                         OR e."metadata"->>'source' <> 'spacy-dep')
                    AND NOT EXISTS (
                        SELECT 1 FROM "memory_query_index" q
                         WHERE q."memoryId" = e."sourceMemoryId"
                           AND q."generator" = $1
                    )
                  LIMIT 50`,
                [KG_FACT_GENERATOR],
            ) as Array<{ platformId: string, projectId: string | null }>

            if (pending.length === 0) {
                log.debug('kg-fact-index-sweep: nothing pending')
                return
            }
            let indexed = 0
            let projects = 0
            for (const p of pending) {
                if (Date.now() - started > budgetMs) break
                projects++
                let offset = 0
                for (;;) {
                    if (Date.now() - started > budgetMs) break
                    const r = await backfillKgFactIndex({
                        platformId: p.platformId,
                        projectId: p.projectId,
                        limit: pageSize,
                        offset,
                        mode: 'incremental',
                        log,
                    })
                    indexed += r.indexed
                    offset = r.nextOffset
                    if (r.done) break
                }
            }
            log.info({ projects, indexed, ms: Date.now() - started },
                'kg-fact-index-sweep: complete')
        }
        catch (err) {
            log.warn({ err }, 'kg-fact-index-sweep: failed (next cycle continues)')
        }
    })

    /**
     * Session-scoped fact extraction, for projects that opted in.
     *
     * Without this, extraction only ever ran when someone called the admin
     * endpoint by hand -- so a customer's new conversations produced no facts
     * at all, and the whole extraction pipeline was a manual tool rather than a
     * product feature.
     *
     * OPT-IN and BUDGETED, unlike the fact-index sweep. That one embeds text
     * that already exists and is effectively free. This one is an LLM call per
     * session: running it for everyone by default would spend a customer's
     * money on work they never asked for, and running it unbounded would
     * re-extract whole histories.
     */
    systemJobHandlers.registerJobHandler(SystemJobName.MEMORY_SESSION_EXTRACT_SWEEP, async () => {
        const log = app.log
        const budgetMs = Math.max(10_000, Number(process.env.AP_MEMORY_SESSION_SWEEP_BUDGET_MS ?? 45_000))
        const started = Date.now()
        const ds = databaseConnection()
        try {
            // Only projects that HAVE brains with memories; the opt-in is
            // checked per project below.
            const candidates = await ds.query(
                `SELECT DISTINCT m."platformId", m."projectId", m."brainId"
                   FROM "clawdbot_memory_item" m
                  WHERE m."brainId" IS NOT NULL
                    AND m."projectId" IS NOT NULL
                  LIMIT 200`,
            ) as Array<{ platformId: string, projectId: string, brainId: string }>

            let brains = 0
            let facts = 0
            let skipped = 0
            for (const c of candidates) {
                if (Date.now() - started > budgetMs) break
                const tuned = await memorySettingsService.get(c.projectId)
                if (tuned.sessionExtraction?.enabled !== true) { skipped++; continue }
                const cap = Math.max(1, Math.min(200,
                    tuned.sessionExtraction?.maxSessionsPerCycle ?? 5))
                try {
                    const r = await writeSessionExtractions({
                        platformId: c.platformId,
                        projectId: c.projectId,
                        brainId: c.brainId,
                        sessionLimit: cap,
                        // Never `reset` on a schedule: that would delete the
                        // brain's facts every cycle and pay to rebuild them.
                        onlyUnprocessed: true,
                        log,
                    })
                    brains++
                    facts += r.factsWritten
                }
                catch (err) {
                    log.warn({ err, brainId: c.brainId },
                        'session-extract-sweep: brain failed (next cycle retries)')
                }
            }
            if (brains > 0) {
                log.info({ brains, facts, skipped, ms: Date.now() - started },
                    'session-extract-sweep: complete')
            }
        }
        catch (err) {
            log.warn({ err }, 'session-extract-sweep: failed (next cycle continues)')
        }
    })

    app.addHook('onReady', async () => {
        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.MEMORY_AUDIT_RETENTION,
                data: {},
                jobId: 'memory-audit-retention-repeating',
            },
            // Run daily at 03:17 UTC. Off-peak; staggered so it doesn't
            // collide with other 03:00-on-the-hour jobs.
            schedule: { type: 'repeated', cron: '17 3 * * *' },
        })
        app.log.info({ retentionDays }, 'Memory audit retention job registered (daily)')

        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.MEMORY_GRAPH_BACKFILL_SWEEP,
                data: {},
                jobId: 'memory-graph-backfill-sweep-repeating',
            },
            // Every 15 min. Quick enough to feel responsive, sparse enough
            // not to thrash extraction quotas when there's no backlog.
            schedule: { type: 'repeated', cron: '*/15 * * * *' },
            // No retries: the sweep is idempotent forward progress bounded by
            // its own wall-clock budget, so a failed/timed-out cycle must NOT
            // be retried by BullMQ — the next scheduled run continues the
            // backlog. (attempts:3 previously ran the job at ~3× cadence.)
            customConfig: { attempts: 1 },
        })
        app.log.info('Memory graph backfill sweep registered (every 15 min)')

        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.MEMORY_KG_FACT_INDEX_SWEEP,
                data: {},
                jobId: 'memory-kg-fact-index-sweep-repeating',
            },
            // Every 20 min, offset from the graph sweep's :00/:15/:30/:45 so
            // the two do not contend for the embed box. The graph sweep WRITES
            // the edges this one then renders, so it must not run first on the
            // same tick and find nothing.
            schedule: { type: 'repeated', cron: '7,27,47 * * * *' },
            // Idempotent forward progress inside a wall-clock budget, so a
            // timed-out cycle must not be retried — that is what ran an earlier
            // sweep at ~3x its intended cadence.
            customConfig: { attempts: 1 },
        })
        app.log.info('Memory KG fact index sweep registered (every 20 min)')

        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.MEMORY_SESSION_EXTRACT_SWEEP,
                data: {},
                jobId: 'memory-session-extract-sweep-repeating',
            },
            // Hourly, at :37. Far less frequent than the index sweep because
            // each cycle costs LLM calls, and new sessions arrive at
            // conversation pace, not at retrieval pace.
            schedule: { type: 'repeated', cron: '37 * * * *' },
            // Idempotent forward progress inside a budget; a retried cycle
            // would just spend the budget again.
            customConfig: { attempts: 1 },
        })
        app.log.info('Memory session extraction sweep registered (hourly, opt-in per project)')

        // Episodic→semantic consolidation — nightly at 04:23 UTC. Off-peak
        // and staggered away from the 03:17 audit-retention job. The job
        // itself is a no-op unless AP_MEMORY_CONSOLIDATION_ENABLED=true, so
        // registering the schedule unconditionally is safe: it cannot touch
        // memory in prod until the flag is flipped.
        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.CONSOLIDATE_MEMORIES,
                data: {},
                jobId: 'consolidate-memories-repeating',
            },
            schedule: { type: 'repeated', cron: '23 4 * * *' },
        })
        app.log.info(
            { enabled: process.env.AP_MEMORY_CONSOLIDATION_ENABLED === 'true' },
            'Memory consolidation job registered (nightly, env-gated)',
        )

        // Auto-learned brains — nightly at 05:07 UTC. Off-peak and staggered
        // away from the 03:17 / 04:23 memory jobs. The handler is a no-op
        // unless AP_MEMORY_AUTO_BRAIN_ENABLED=true AND a project opted in, so
        // registering unconditionally can't touch prod until the flag flips.
        await systemJobsSchedule(app.log).upsertJob({
            job: {
                name: SystemJobName.MEMORY_AUTO_BRAIN_TICK,
                data: {},
                jobId: 'memory-auto-brain-tick-repeating',
            },
            schedule: { type: 'repeated', cron: '7 5 * * *' },
        })
        app.log.info(
            { enabled: process.env.AP_MEMORY_AUTO_BRAIN_ENABLED === 'true' },
            'Memory auto-brain job registered (nightly, env-gated)',
        )
    })
}
