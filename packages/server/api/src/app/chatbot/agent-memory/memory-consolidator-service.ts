import {
    apId,
    MemoryItemSource,
    MemoryItemType,
    MemoryScope,
    MemoryStatus,
} from '@activepieces/shared'
import { generateText } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { databaseConnection } from '../../database/database-connection'
import { agentLLMProvider } from './local-llm-stubs'
import { agentMemoryService } from './agent-memory-item-service'
import { recomputeConfidence } from './confidence-model'

/**
 * Sleep-time consolidator (minimal v1).
 *
 * Two operations on a project's memory store, both safe to run on
 * demand (admin trigger) or on a schedule (TIER 3 wiring):
 *
 *   1. dedup() — find pairs of near-identical memories in the same scope
 *      and supersede the older with the newer. Threshold tunable per
 *      call; 0.95 cosine similarity is a strong "these say the same
 *      thing" signal.
 *
 *   2. decay() — knock down `importance` on memories that haven't been
 *      accessed in a while. Half-life parameter mirrors the recency
 *      decay in the unified scorer (default 30 days for decay vs 1 week
 *      for the scorer's recency component — decay should bite slower).
 *
 * Future operations queued in TIER 3:
 *   - Pattern promotion (auto-promote tool patterns past a threshold to
 *     PROJECT scope).
 *   - Pending review auto-reject after N days untouched.
 *   - LLM-driven block compaction when sizeLimitTokens exceeded.
 *
 * Design note: this lives outside the main memory service to keep its
 * destructive-mutation pathways visible in code review. Anything that
 * supersedes or decays stored memory should be inspectable in one
 * file, not grepped for across the service surface.
 */

export type DedupResult = {
    pairsExamined: number
    supersededCount: number
}

export type DecayResult = {
    rowsDecayed: number
    averageDecayFactor: number
}

export type MergeResult = {
    clustersFound: number
    clustersMerged: number
    /** Clusters the model declined to merge losslessly. Left untouched. */
    clustersAbstained: number
    memoriesSuperseded: number
}

export type ConfidenceResult = {
    rowsExamined: number
    rowsChanged: number
    averageDelta: number
}

const DEFAULT_DEDUP_THRESHOLD = 0.95
const DEFAULT_DECAY_HALF_LIFE_DAYS = 30
const DEFAULT_DECAY_MIN_AGE_DAYS = 7
const DEFAULT_DECAY_MIN_IMPORTANCE = 1

/**
 * Merge floor, below dedup's 0.95 on purpose. At 0.95 two rows are saying the
 * same thing and dedup's "keep the newer" is right. The 0.90-0.95 band is
 * where they are the same FACT with different DETAIL, which is exactly the
 * material a merge preserves and dedup throws away.
 */
const DEFAULT_MERGE_THRESHOLD = 0.90

/**
 * Cap on cluster size. A 40-row cluster is not a duplicate group, it is a
 * topic — merging it would collapse a whole subject area into one sentence.
 * Oversized clusters are skipped, not truncated: an arbitrary 8 of 40 is a
 * worse merge than none.
 */
const DEFAULT_MAX_CLUSTER_SIZE = 8

/**
 * Corroboration floor for the confidence pass. Deliberately looser than the
 * merge threshold: two rows can independently support the same fact while
 * being far too different to merge, and that is precisely the evidence
 * confidence wants.
 */
const DEFAULT_CORROBORATION_THRESHOLD = 0.85

export const memoryConsolidatorService = (log: FastifyBaseLogger) => ({
    /**
     * Dedup near-identical memories within a project. For each scope-set,
     * find pairs where cosine similarity >= threshold, mark the older
     * one as superseded by the newer.
     *
     * Limits to `maxPairs` per call to avoid runaway work on first run
     * after a long unconsolidated period.
     */
    async dedup(params: {
        projectId: string
        platformId: string
        threshold?: number
        maxPairs?: number
    }): Promise<DedupResult> {
        const threshold = params.threshold ?? DEFAULT_DEDUP_THRESHOLD
        const maxPairs = params.maxPairs ?? 500
        const ds = databaseConnection()

        // For each pair (a, b) in the same scope where a is older than b,
        // their cosine similarity >= threshold, and both are confirmed —
        // mark a as superseded by b. SELF JOIN with id ordering avoids
        // examining each pair twice.
        const pairs = await ds.query(
            `SELECT a.id AS old_id, b.id AS new_id,
                    1 - (a."embedding" <=> b."embedding") AS similarity
             FROM "clawdbot_memory_item" a
             JOIN "clawdbot_memory_item" b
               ON a."platformId" = b."platformId"
              AND a."projectId" IS NOT DISTINCT FROM b."projectId"
              AND a."scope" = b."scope"
              AND a."chatbotId" IS NOT DISTINCT FROM b."chatbotId"
              AND a."chatIdentityId" IS NOT DISTINCT FROM b."chatIdentityId"
              -- SCOPE TO ONE BRAIN. Without this predicate a memory in a
              -- PURCHASED brain could supersede one in the buyer's own brain
              -- (or vice versa) purely because the two say the same thing --
              -- silent cross-tenant mutation of content someone paid for, on
              -- the product's primary object. Every other scope key was here;
              -- brainId was added to the table later and never reached this
              -- join, and the pass has never run in an environment with more
              -- than one brain per project, so it has never had the chance to
              -- fire.
              AND a."brainId" IS NOT DISTINCT FROM b."brainId"
              AND a."created" < b."created"
             WHERE a."platformId" = $1
               AND a."projectId" = $2
               AND a."status" = 'confirmed'
               AND b."status" = 'confirmed'
               AND a."embedding" IS NOT NULL
               AND b."embedding" IS NOT NULL
               AND 1 - (a."embedding" <=> b."embedding") >= $3
             ORDER BY similarity DESC
             LIMIT $4`,
            [params.platformId, params.projectId, threshold, maxPairs],
        ) as Array<{ old_id: string, new_id: string, similarity: number }>

        let supersededCount = 0
        for (const pair of pairs) {
            // Skip if `old_id` was already superseded by an earlier pair
            // in this batch — chains of near-duplicates collapse cleanly.
            const result = await ds.query(
                `UPDATE "clawdbot_memory_item"
                 SET "status" = $1,
                     "supersededById" = $2,
                     "validTo" = now(),
                     "updated" = now()
                 WHERE "id" = $3 AND "status" = 'confirmed'`,
                [MemoryStatus.SUPERSEDED, pair.new_id, pair.old_id],
            ) as [unknown[], number] | { rowCount?: number }

            const affected = Array.isArray(result) ? result[1] : (result.rowCount ?? 0)
            if (affected > 0) supersededCount++
        }

        log.info({
            projectId: params.projectId,
            pairsExamined: pairs.length,
            supersededCount,
            threshold,
        }, 'memory consolidator: dedup pass complete')

        return { pairsExamined: pairs.length, supersededCount }
    },

    /**
     * Apply forgetting-curve decay to importance. Memories that haven't
     * been accessed in `minAgeDays` get their importance multiplied by
     * `0.5 ^ (daysSinceAccess / halfLifeDays)`, floored at 1.
     *
     * Skips already-low-importance memories to avoid pointless work.
     */
    async decay(params: {
        projectId: string
        platformId: string
        halfLifeDays?: number
        minAgeDays?: number
        minImportance?: number
    }): Promise<DecayResult> {
        const halfLifeDays = params.halfLifeDays ?? DEFAULT_DECAY_HALF_LIFE_DAYS
        const minAgeDays = params.minAgeDays ?? DEFAULT_DECAY_MIN_AGE_DAYS
        const minImportance = params.minImportance ?? DEFAULT_DECAY_MIN_IMPORTANCE
        const ds = databaseConnection()

        // Compute decay in SQL using EXTRACT(EPOCH ...) for timestamp math.
        // ROUND ensures importance stays an integer; GREATEST clamps the
        // floor so we never decay to zero (zero importance == invisible
        // and effectively deleted from retrieval).
        const result = await ds.query(
            `WITH decayed AS (
                UPDATE "clawdbot_memory_item"
                SET "importance" = GREATEST(
                        $4::int,
                        ROUND("importance"::numeric * POWER(
                            0.5,
                            EXTRACT(EPOCH FROM (now() - "lastAccessedAt")) / ($3::numeric * 86400)
                        ))::int
                    ),
                    "updated" = now()
                WHERE "platformId" = $1
                  AND "projectId" = $2
                  AND "status" = 'confirmed'
                  AND "importance" > $4::int
                  AND "lastAccessedAt" < now() - ($5::int || ' days')::interval
                RETURNING "importance"
            )
            SELECT COUNT(*)::int AS rows_decayed,
                   COALESCE(AVG("importance"), 0)::float AS avg_after
            FROM decayed`,
            [params.platformId, params.projectId, halfLifeDays, minImportance, minAgeDays],
        ) as Array<{ rows_decayed: number, avg_after: number }>

        const stats = result[0] ?? { rows_decayed: 0, avg_after: 0 }

        log.info({
            projectId: params.projectId,
            rowsDecayed: stats.rows_decayed,
            averageImportanceAfter: stats.avg_after,
            halfLifeDays,
            minAgeDays,
        }, 'memory consolidator: decay pass complete')

        return {
            rowsDecayed: stats.rows_decayed,
            // The "averageDecayFactor" report shape is intentionally loose
            // — callers care about "did it run, did anything happen."
            averageDecayFactor: stats.avg_after,
        }
    },

    /**
     * MERGE a cluster of near-duplicates into one survivor.
     *
     * WHY THIS EXISTS SEPARATELY FROM dedup()
     *
     * dedup picks the NEWER of a near-identical pair and supersedes the older.
     * That is correct when the two really do say the same thing, and lossy the
     * moment they don't: "prefers Postgres" and "prefers Postgres for anything
     * with relations, Mongo for logs" are 0.95 apart, and dedup keeps whichever
     * happened to be written second. The qualifier is not deleted — it is
     * superseded, which every retrieval arm filters out — so it is gone from
     * the product and present in the table, which is the worst of both.
     *
     * WHY IT WRITES A NEW ROW INSTEAD OF EDITING ONE
     *
     * It never rewrites stored content. Verbatim recall of what was actually
     * said is a property of this product — the moment we edit a stored row we
     * can answer "what we decided she meant" and no longer "what she said"
     * (the same rule first-person.ts follows by annotating the RETURNED copy
     * rather than the row). So the merge writes a NEW memory carrying the
     * union, and supersedes the members onto it. Actives collapse to one
     * coherent row; the originals stay verbatim and asOf-queryable behind it.
     *
     * WHY IT IS ALLOWED TO ABSTAIN
     *
     * A merge that silently drops a fact is strictly worse than no merge: it
     * converts N recoverable rows into one confident wrong one. The model is
     * required to reproduce every distinct fact in the cluster and to return
     * nothing if it cannot, and an abstention leaves the cluster untouched for
     * dedup or a human to handle.
     */
    async merge(params: {
        projectId: string
        platformId: string
        /** Cluster floor. Lower than dedup's 0.95: this pass exists for the
         *  band where rows are near-identical but each carries detail. */
        threshold?: number
        maxClusters?: number
        maxClusterSize?: number
        /** Find and report clusters, call no LLM, write nothing. */
        dryRun?: boolean
    }): Promise<MergeResult> {
        const threshold = params.threshold ?? DEFAULT_MERGE_THRESHOLD
        const maxClusters = params.maxClusters ?? 50
        const maxClusterSize = params.maxClusterSize ?? DEFAULT_MAX_CLUSTER_SIZE
        const ds = databaseConnection()

        const pairs = await ds.query(
            `SELECT a.id AS a_id, b.id AS b_id
             FROM "clawdbot_memory_item" a
             JOIN "clawdbot_memory_item" b
               ON a."platformId" = b."platformId"
              AND a."projectId" IS NOT DISTINCT FROM b."projectId"
              AND a."scope" = b."scope"
              AND a."chatbotId" IS NOT DISTINCT FROM b."chatbotId"
              AND a."chatIdentityId" IS NOT DISTINCT FROM b."chatIdentityId"
              AND a."brainId" IS NOT DISTINCT FROM b."brainId"
              AND a."created" < b."created"
             WHERE a."platformId" = $1
               AND a."projectId" = $2
               AND a."status" = 'confirmed'
               AND b."status" = 'confirmed'
               AND a."archivedAt" IS NULL
               AND b."archivedAt" IS NULL
               AND a."embedding" IS NOT NULL
               AND b."embedding" IS NOT NULL
               AND 1 - (a."embedding" <=> b."embedding") >= $3
             ORDER BY 1 - (a."embedding" <=> b."embedding") DESC
             LIMIT $4`,
            [params.platformId, params.projectId, threshold, maxClusters * maxClusterSize],
        ) as Array<{ a_id: string, b_id: string }>

        const clusters = buildClusters(pairs, maxClusterSize)
        const result: MergeResult = {
            clustersFound: clusters.length,
            clustersMerged: 0,
            clustersAbstained: 0,
            memoriesSuperseded: 0,
        }
        if (params.dryRun || clusters.length === 0) {
            log.info({ projectId: params.projectId, ...result, dryRun: params.dryRun === true },
                'memory consolidator: merge pass (no writes)')
            return result
        }

        for (const ids of clusters.slice(0, maxClusters)) {
            try {
                // Re-read under current status: an earlier cluster in this same
                // pass may already have superseded a member, and merging a row
                // that is no longer active would resurrect it.
                const members = await ds.query(
                    `SELECT "id", "content", "importance", "brainId", "scope",
                            "validFrom", "chatbotId", "chatIdentityId", "category"
                     FROM "clawdbot_memory_item"
                     WHERE "id" = ANY($1::text[]) AND "status" = 'confirmed'
                     ORDER BY "created" ASC`,
                    [ids],
                ) as Array<{
                    id: string, content: string, importance: number, brainId: string | null,
                    scope: string, validFrom: Date, chatbotId: string | null,
                    chatIdentityId: string | null, category: string | null,
                }>
                if (members.length < 2) continue

                const merged = await callMergeLlm(log, {
                    platformId: params.platformId,
                    members: members.map((m) => ({ id: m.id, content: m.content })),
                })
                if (merged == null) {
                    result.clustersAbstained++
                    continue
                }

                const survivor = await agentMemoryService(log).create({
                    projectId: params.projectId,
                    platformId: params.platformId,
                    request: {
                        content: merged,
                        type: MemoryItemType.SUMMARY,
                        scope: members[0].scope as MemoryScope,
                        // The merged row must be at least as retrievable as the
                        // most important thing it absorbed, or merging demotes
                        // a memory purely for having had a duplicate.
                        importance: Math.min(10, Math.max(...members.map((m) => m.importance ?? 5))),
                        source: MemoryItemSource.INFERRED,
                        category: members[0].category ?? undefined,
                        brainId: members[0].brainId ?? undefined,
                        chatbotId: members[0].chatbotId ?? undefined,
                        chatIdentityId: members[0].chatIdentityId ?? undefined,
                        // Bi-temporal: the merged fact has been true since the
                        // EARLIEST member said it, not since the merge ran. A
                        // survivor stamped `now` would silently answer "since
                        // when?" with the date of a maintenance job.
                        validFrom: new Date(Math.min(...members.map((m) => new Date(m.validFrom).getTime()))).toISOString(),
                        metadata: {
                            mergedFrom: members.map((m) => m.id),
                            sourceMemoryIds: members.map((m) => m.id),
                            proofCount: members.length,
                            mergeThreshold: threshold,
                        },
                    },
                })

                for (const m of members) {
                    const updated = await ds.query(
                        `UPDATE "clawdbot_memory_item"
                            SET "status" = $1, "supersededById" = $2,
                                "validTo" = now(), "updated" = now()
                          WHERE "id" = $3 AND "status" = 'confirmed'`,
                        [MemoryStatus.SUPERSEDED, survivor.id, m.id],
                    ) as [unknown[], number] | { rowCount?: number }
                    const affected = Array.isArray(updated) ? updated[1] : (updated.rowCount ?? 0)
                    if (affected > 0) result.memoriesSuperseded++
                }
                result.clustersMerged++
            }
            catch (err) {
                // One bad cluster must not abort the project's pass.
                log.warn({ err, projectId: params.projectId }, 'memory consolidator: merge cluster failed')
                result.clustersAbstained++
            }
        }

        log.info({ projectId: params.projectId, ...result, threshold },
            'memory consolidator: merge pass complete')
        return result
    },

    /**
     * Recompute `confidence` from accumulated evidence.
     *
     * The column defaults to 1.0, is filtered on by the token budgeter at 0.7,
     * and was written once at ingest and never revisited — so every row passed
     * every threshold and the filter selected nothing. See confidence-model.ts
     * for the curve and, more importantly, for why this ADJUSTS rather than
     * deriving from scratch.
     *
     * Bounded on purpose. Corroboration is a nearest-neighbour question, and
     * asking it for all 182k rows of a real project is an O(n^2) self-join that
     * would run all night. Candidates are capped and ordered by evidence: rated
     * rows first (a human is waiting on that to mean something), then recently
     * touched ones. Everything else keeps the confidence it has until a later
     * pass reaches it, which is correct — no evidence, no change.
     */
    async recomputeConfidences(params: {
        projectId: string
        platformId: string
        corroborationThreshold?: number
        maxRows?: number
        windowDays?: number
    }): Promise<ConfidenceResult> {
        const threshold = params.corroborationThreshold ?? DEFAULT_CORROBORATION_THRESHOLD
        const maxRows = params.maxRows ?? 500
        const windowDays = params.windowDays ?? 30
        const ds = databaseConnection()

        const candidates = await ds.query(
            `SELECT "id", "confidence", "positiveRatingCount", "negativeRatingCount",
                    ("confirmedByUserId" IS NOT NULL) AS human_confirmed,
                    "brainId", "scope", "embedding"::text AS embedding
             FROM "clawdbot_memory_item"
             WHERE "platformId" = $1
               AND "projectId" = $2
               AND "status" = 'confirmed'
               AND "archivedAt" IS NULL
               AND "embedding" IS NOT NULL
               AND ("positiveRatingCount" > 0
                    OR "negativeRatingCount" > 0
                    OR "updated" >= now() - ($3::int || ' days')::interval)
             ORDER BY ("positiveRatingCount" + "negativeRatingCount") DESC, "updated" DESC
             LIMIT $4`,
            [params.platformId, params.projectId, windowDays, maxRows],
        ) as Array<{
            id: string, confidence: number, positiveRatingCount: number,
            negativeRatingCount: number, human_confirmed: boolean,
            brainId: string | null, scope: string, embedding: string,
        }>

        let rowsChanged = 0
        let deltaSum = 0

        for (const row of candidates) {
            try {
                // Per-row ANN count rather than a global self-join, so this uses
                // the pgvector index instead of materialising the cross product.
                const corr = await ds.query(
                    `SELECT COUNT(*)::int AS n
                     FROM "clawdbot_memory_item" b
                     WHERE b."platformId" = $1
                       AND b."projectId" = $2
                       AND b."id" <> $3
                       AND b."status" = 'confirmed'
                       AND b."archivedAt" IS NULL
                       AND b."brainId" IS NOT DISTINCT FROM $4
                       AND b."scope" = $5
                       AND b."embedding" IS NOT NULL
                       AND 1 - (b."embedding" <=> $6::vector) >= $7`,
                    [params.platformId, params.projectId, row.id, row.brainId, row.scope, row.embedding, threshold],
                ) as Array<{ n: number }>

                const corroborations = corr[0]?.n ?? 0
                const next = recomputeConfidence({
                    current: row.confidence,
                    corroborations,
                    positiveRatings: row.positiveRatingCount,
                    negativeRatings: row.negativeRatingCount,
                    humanConfirmed: row.human_confirmed === true,
                })

                const delta = next - row.confidence
                // Float epsilon: a no-op UPDATE still bumps `updated`, which
                // would drag every untouched row into the next pass's recency
                // window and make the candidate set grow without bound.
                if (Math.abs(delta) < 1e-6) continue

                await ds.query(
                    `UPDATE "clawdbot_memory_item"
                        SET "confidence" = $2, "updated" = now()
                      WHERE "id" = $1`,
                    [row.id, next],
                )
                rowsChanged++
                deltaSum += delta
            }
            catch (err) {
                log.warn({ err, memoryId: row.id }, 'memory consolidator: confidence recompute failed for row')
            }
        }

        const out: ConfidenceResult = {
            rowsExamined: candidates.length,
            rowsChanged,
            averageDelta: rowsChanged > 0 ? deltaSum / rowsChanged : 0,
        }
        log.info({ projectId: params.projectId, ...out, threshold }, 'memory consolidator: confidence pass complete')
        return out
    },

    /**
     * The nightly lifecycle, in dependency order.
     *
     *   merge   -> collapse near-duplicate CLUSTERS into one lossless survivor
     *   dedup   -> supersede whatever exact duplicates merge left behind
     *   decay   -> age out importance for memories nothing reads
     *   confidence -> re-score what the corpus and its readers now support
     *
     * Order matters. merge runs FIRST because dedup is lossy: let dedup go
     * first and the qualifier-carrying member of a cluster is already
     * superseded by the time merge could have preserved it. confidence runs
     * LAST because merge and dedup both change how many corroborating rows
     * exist, which is one of its inputs.
     *
     * merge is separately gated and OFF by default. It is the only step here
     * that both invokes a model and supersedes rows on the strength of that
     * model's output, so it is the only one whose worst case is a confident
     * wrong memory rather than a stale one. It stays opt-in until measured.
     */
    async runAll(params: {
        projectId: string
        platformId: string
    }): Promise<{ dedup: DedupResult, decay: DecayResult, merge: MergeResult, confidence: ConfidenceResult }> {
        const mergeEnabled = process.env.AP_MEMORY_MERGE_ENABLED === 'true'
        const merge = mergeEnabled
            ? await this.merge(params)
            : { clustersFound: 0, clustersMerged: 0, clustersAbstained: 0, memoriesSuperseded: 0 }
        const dedup = await this.dedup(params)
        const decay = await this.decay(params)
        const confidence = await this.recomputeConfidences(params)
        return { dedup, decay, merge, confidence }
    },

    /**
     * LLM-driven consolidation — the deductive counterpart to the
     * inductive pattern miner.
     *
     * For one subject (or every subject in the project), batch the
     * recent activity memories + existing observations and ask an
     * LLM to emit create/update/supersede actions. Each observation
     * is a one-facet-per-row distilled fact ("Sarah prefers Tony's
     * Pizzeria") with proofCount + sourceMemoryIds for provenance.
     *
     * Architectural pattern lifted from vectorize-io/hindsight's
     * consolidator. Slots above the inductive mining layer:
     *
     *   raw memories
     *      ↓
     *   inductive mining  (Rust, pattern algorithms — what's repeating?)
     *      ↓
     *   deductive consolidation  (this method — what's true about them?)
     *      ↓
     *   observation memory items (type=OBSERVATION, recall-ready)
     */
    async consolidate(params: {
        projectId: string
        platformId: string
        /** Restrict to one subject. Omit for project-wide bulk pass. */
        subject?: { kind: string; externalId: string }
        /** How far back to scan for new activity. Default 30. */
        windowDays?: number
        /** Skip the LLM call entirely; useful when integrating from a worker
         *  that already batches across subjects. */
        dryRun?: boolean
    }): Promise<ConsolidateResult> {
        const startedAt = Date.now()
        const ds = databaseConnection()
        const windowDays = Math.max(1, Math.min(params.windowDays ?? 30, 365))
        const sinceMs = Date.now() - windowDays * 86_400_000

        // Pull recent activity memories for the subject (or the project).
        const args: unknown[] = [params.projectId, new Date(sinceMs).toISOString()]
        let subjectFilter = ''
        if (params.subject) {
            args.push(params.subject.kind, params.subject.externalId)
            subjectFilter = `
              AND m."metadata" @> jsonb_build_object(
                  'subject', jsonb_build_object('kind', $3::text, 'externalId', $4::text)
              )`
        }
        const recent = (await ds.query(
            `SELECT m."id", m."content", m."type", m."metadata", m."created"
             FROM "clawdbot_memory_item" m
             WHERE m."projectId" = $1
               AND m."created" >= $2
               AND m."type" IN ('event', 'observation', 'interaction')
               AND m."status" = 'confirmed'
               ${subjectFilter}
             ORDER BY m."created" DESC
             LIMIT 200`,
            args,
        )) as Array<{
            id: string
            content: string
            type: string
            metadata: Record<string, unknown> | null
            created: Date
        }>

        if (recent.length === 0) {
            return {
                subjectsConsidered: 0,
                observationsCreated: 0,
                observationsUpdated: 0,
                observationsSuperseded: 0,
                durationMs: Date.now() - startedAt,
            }
        }

        // Group by subject (when bulk-mode).
        const groups = groupMemoriesBySubject(recent)
        let observationsCreated = 0
        let observationsUpdated = 0
        let observationsSuperseded = 0

        for (const [subjectKey, items] of groups) {
            const subject = parseSubjectKey(subjectKey)
            if (!subject) continue

            // Pull existing observations for this subject.
            const existing = (await ds.query(
                `SELECT m."id", m."content", m."metadata"
                 FROM "clawdbot_memory_item" m
                 WHERE m."projectId" = $1
                   AND m."type" = 'observation'
                   AND m."status" = 'confirmed'
                   AND m."metadata" @> jsonb_build_object(
                       'subject', jsonb_build_object('kind', $2::text, 'externalId', $3::text)
                   )
                 LIMIT 100`,
                [params.projectId, subject.kind, subject.externalId],
            )) as Array<{ id: string; content: string; metadata: Record<string, unknown> | null }>

            if (params.dryRun) {
                continue
            }

            const actions = await callConsolidatorLlm(log, {
                platformId: params.platformId,
                subject,
                newMemories: items.map((i) => ({ id: i.id, content: i.content })),
                existingObservations: existing.map((e) => ({
                    id: e.id,
                    content: e.content,
                    proofCount: (e.metadata?.proofCount as number) ?? 1,
                    sourceMemoryIds: (e.metadata?.sourceMemoryIds as string[]) ?? [],
                })),
            })

            for (const action of actions) {
                try {
                    if (action.kind === 'create') {
                        await agentMemoryService(log).create({
                            projectId: params.projectId,
                            platformId: params.platformId,
                            request: {
                                content: action.content,
                                type: MemoryItemType.OBSERVATION,
                                scope: MemoryScope.PROJECT,
                                importance: Math.min(10, 5 + Math.floor(action.sourceMemoryIds.length / 2)),
                                source: MemoryItemSource.INFERRED,
                                metadata: {
                                    subject,
                                    proofCount: action.sourceMemoryIds.length,
                                    sourceMemoryIds: action.sourceMemoryIds,
                                    consolidatorVersion: 1,
                                },
                            },
                        })
                        observationsCreated++
                    }
                    else if (action.kind === 'update') {
                        // Merge new source ids + bump proofCount.
                        const target = existing.find((e) => e.id === action.observationId)
                        if (!target) continue
                        const prior = (target.metadata?.sourceMemoryIds as string[]) ?? []
                        const merged = Array.from(new Set([...prior, ...action.sourceMemoryIds]))
                        await ds.query(
                            `UPDATE "clawdbot_memory_item"
                             SET "content" = $1,
                                 "metadata" = jsonb_set(jsonb_set(COALESCE("metadata", '{}'::jsonb), '{proofCount}', to_jsonb($2::int)), '{sourceMemoryIds}', to_jsonb($3::text[])),
                                 "updated" = now()
                             WHERE "id" = $4`,
                            [action.content, merged.length, merged, action.observationId],
                        )
                        observationsUpdated++
                    }
                    else if (action.kind === 'supersede') {
                        await ds.query(
                            `UPDATE "clawdbot_memory_item"
                             SET "status" = 'superseded', "updated" = now()
                             WHERE "id" = $1`,
                            [action.observationId],
                        )
                        observationsSuperseded++
                    }
                }
                catch (err) {
                    log.warn(
                        { err, action: action.kind, observationId: 'observationId' in action ? action.observationId : null },
                        'consolidator action failed; continuing',
                    )
                }
            }
        }

        return {
            subjectsConsidered: groups.size,
            observationsCreated,
            observationsUpdated,
            observationsSuperseded,
            durationMs: Date.now() - startedAt,
        }
    },
})

export type ConsolidateResult = {
    subjectsConsidered: number
    observationsCreated: number
    observationsUpdated: number
    observationsSuperseded: number
    durationMs: number
}

// ─── Consolidator helpers ────────────────────────────────────────────

type SubjectKey = string // formatted as "kind::externalId"

function subjectKeyOf(metadata: Record<string, unknown> | null): SubjectKey | null {
    const s = metadata?.subject as { kind?: string; externalId?: string } | undefined
    if (!s?.kind || !s?.externalId) return null
    return `${s.kind}::${s.externalId}`
}

function parseSubjectKey(key: SubjectKey): { kind: string; externalId: string } | null {
    const idx = key.indexOf('::')
    if (idx < 0) return null
    return { kind: key.slice(0, idx), externalId: key.slice(idx + 2) }
}

function groupMemoriesBySubject<T extends { metadata: Record<string, unknown> | null }>(
    items: T[],
): Map<SubjectKey, T[]> {
    const out = new Map<SubjectKey, T[]>()
    for (const item of items) {
        const key = subjectKeyOf(item.metadata)
        if (!key) continue
        const list = out.get(key) ?? []
        list.push(item)
        out.set(key, list)
    }
    return out
}

type ConsolidatorAction =
    | { kind: 'create'; content: string; sourceMemoryIds: string[] }
    | { kind: 'update'; observationId: string; content: string; sourceMemoryIds: string[] }
    | { kind: 'supersede'; observationId: string }

/**
 * Call the LLM with a hindsight-style consolidation prompt. The model
 * is forced to emit a strict JSON array of actions; if parsing fails
 * we return [] rather than throw so a single bad response doesn't
 * cancel the rest of the bulk run.
 *
 * NO COMPUTATION RULE (from hindsight): the model must not derive new
 * facts from existing observations — only merge, contradict, or skip.
 * Inductive pattern mining (Rust) handles the derivation side.
 */
async function callConsolidatorLlm(
    log: FastifyBaseLogger,
    params: {
        platformId: string
        subject: { kind: string; externalId: string }
        newMemories: Array<{ id: string; content: string }>
        existingObservations: Array<{ id: string; content: string; proofCount: number; sourceMemoryIds: string[] }>
    },
): Promise<ConsolidatorAction[]> {
    if (params.newMemories.length === 0) return []

    const systemPrompt = `You consolidate raw activity memories about ONE subject into a small set of durable observations.

NO COMPUTATION RULE: do not derive new facts that aren't already stated in the memories. You merge, contradict, or skip — nothing else.

For each new memory, decide ONE action:
  - "create"     : the memory adds a fact no existing observation captures
  - "update"     : the memory reinforces an existing observation — extend its content and add source ids
  - "supersede"  : the memory contradicts an existing observation — mark the old one superseded
  - "skip"       : redundant with an existing observation, no merge needed

Output STRICT JSON: an array of action objects. No commentary, no markdown.

Action shapes:
  { "kind": "create",    "content": "...", "sourceMemoryIds": ["mid"] }
  { "kind": "update",    "observationId": "oid", "content": "...", "sourceMemoryIds": ["mid"] }
  { "kind": "supersede", "observationId": "oid" }
  { "kind": "skip" }   ← not returned; just don't emit an action for skipped memories

Keep observations short (under 200 chars) and specific. Phrase as durable facts about the subject.`

    const userPayload = JSON.stringify({
        subject: params.subject,
        newMemories: params.newMemories,
        existingObservations: params.existingObservations.map((e) => ({
            id: e.id,
            content: e.content,
            proofCount: e.proofCount,
        })),
    })

    let resultText: string
    try {
        const config = await agentLLMProvider(log).resolveConfig({
            platformId: params.platformId,
            aiProvider: 'anthropic',
            modelName: 'claude-haiku-4-5-20251001',
            temperature: 0.1,
            maxTokens: 2048,
            maxSteps: 1,
        })
        const model = agentLLMProvider(log).buildModel(config)
        const result = await generateText({
            model,
            system: systemPrompt,
            messages: [{ role: 'user', content: userPayload }],
            maxOutputTokens: 2048,
        })
        resultText = result.text.trim()
    }
    catch (err) {
        log.warn({ err, subject: params.subject }, 'consolidator LLM call failed')
        return []
    }

    // Strip code fences if the model added them.
    const cleaned = resultText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()

    let parsed: unknown
    try {
        parsed = JSON.parse(cleaned)
    }
    catch (err) {
        log.warn({ err, preview: cleaned.slice(0, 200) }, 'consolidator JSON parse failed')
        return []
    }
    if (!Array.isArray(parsed)) return []

    const actions: ConsolidatorAction[] = []
    for (const raw of parsed) {
        if (typeof raw !== 'object' || raw === null) continue
        const r = raw as Record<string, unknown>
        const kind = r.kind
        if (kind === 'create' && typeof r.content === 'string') {
            actions.push({
                kind: 'create',
                content: r.content,
                sourceMemoryIds: Array.isArray(r.sourceMemoryIds)
                    ? r.sourceMemoryIds.filter((x): x is string => typeof x === 'string')
                    : [],
            })
        }
        else if (kind === 'update' && typeof r.observationId === 'string' && typeof r.content === 'string') {
            actions.push({
                kind: 'update',
                observationId: r.observationId,
                content: r.content,
                sourceMemoryIds: Array.isArray(r.sourceMemoryIds)
                    ? r.sourceMemoryIds.filter((x): x is string => typeof x === 'string')
                    : [],
            })
        }
        else if (kind === 'supersede' && typeof r.observationId === 'string') {
            actions.push({ kind: 'supersede', observationId: r.observationId })
        }
        // 'skip' produces no action by design.
    }
    return actions
}


/**
 * Group near-duplicate PAIRS into connected clusters (union-find).
 *
 * Pairs arrive independently, so {A,B} and {B,C} are two rows that describe
 * one three-member cluster. Merging them pairwise would write two survivors
 * for one group of duplicates and leave B superseded onto both — which is how
 * a dedup pass creates the duplicates it was run to remove.
 *
 * Clusters larger than `maxSize` are DROPPED rather than truncated: see
 * DEFAULT_MAX_CLUSTER_SIZE.
 */
export function buildClusters(
    pairs: Array<{ a_id: string, b_id: string }>,
    maxSize: number,
): string[][] {
    const parent = new Map<string, string>()
    const find = (x: string): string => {
        let root = parent.get(x) ?? x
        if (root !== x) {
            root = find(root)
            parent.set(x, root)
        }
        return root
    }
    const union = (a: string, b: string): void => {
        const ra = find(a)
        const rb = find(b)
        if (ra !== rb) parent.set(ra, rb)
    }

    for (const { a_id, b_id } of pairs) {
        if (!parent.has(a_id)) parent.set(a_id, a_id)
        if (!parent.has(b_id)) parent.set(b_id, b_id)
        union(a_id, b_id)
    }

    const groups = new Map<string, string[]>()
    for (const id of parent.keys()) {
        const root = find(id)
        const g = groups.get(root)
        if (g) g.push(id)
        else groups.set(root, [id])
    }

    return [...groups.values()]
        .filter((g) => g.length >= 2 && g.length <= maxSize)
        // Biggest first: a 5-row cluster is more duplication removed per LLM
        // call than a 2-row one, and the pass is capped by call count.
        .sort((a, b) => b.length - a.length)
}

/**
 * Ask the model for ONE statement covering every distinct fact in the cluster.
 *
 * Returns null on abstention, on any parse/transport failure, and on a result
 * that looks lossy. Every failure mode collapses to "don't merge this", which
 * is always safe: the cluster stays exactly as it is.
 */
async function callMergeLlm(
    log: FastifyBaseLogger,
    params: {
        platformId: string
        members: Array<{ id: string, content: string }>
    },
): Promise<string | null> {
    const systemPrompt = `You merge several near-duplicate memories into ONE statement.

HARD RULES:
1. The merged statement must preserve EVERY distinct fact, qualifier, number, date and name that appears in ANY input. You are combining, never summarising.
2. Invent nothing. If a fact is not in an input, it may not appear in the output.
3. If the inputs disagree on a fact, that is a CONTRADICTION, not a duplicate — abstain.
4. If you cannot satisfy rule 1 in one natural statement, abstain.

To abstain, return exactly: {"merged": null}
Otherwise return exactly: {"merged": "<the combined statement>"}

STRICT JSON. No commentary, no markdown.`

    const userPayload = JSON.stringify({ memories: params.members.map((m) => m.content) })

    let text: string
    try {
        const config = await agentLLMProvider(log).resolveConfig({
            platformId: params.platformId,
            aiProvider: 'anthropic',
            modelName: 'claude-haiku-4-5-20251001',
            // Near-zero: a merge is a mechanical recombination of given facts,
            // and sampling variety here is variety in what gets dropped.
            temperature: 0,
            maxTokens: 1024,
            maxSteps: 1,
        })
        const model = agentLLMProvider(log).buildModel(config)
        const result = await generateText({
            model,
            system: systemPrompt,
            messages: [{ role: 'user', content: userPayload }],
            maxOutputTokens: 1024,
        })
        text = result.text.trim()
    }
    catch (err) {
        log.warn({ err }, 'memory consolidator: merge LLM call failed — abstaining')
        return null
    }

    try {
        const fenced = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
        const parsed = JSON.parse(fenced) as { merged?: string | null }
        const merged = typeof parsed.merged === 'string' ? parsed.merged.trim() : null
        if (merged == null || merged.length === 0) return null

        // Cheap loss guard. A merge of N statements that comes back shorter
        // than the LONGEST input has dropped something — it cannot contain a
        // superset of the facts in fewer characters than the biggest member.
        // Catches the common failure (the model summarised) without pretending
        // to verify entailment.
        const longest = Math.max(...params.members.map((m) => m.content.trim().length))
        if (merged.length < longest) {
            log.info({ mergedLength: merged.length, longest },
                'memory consolidator: merge result shorter than its longest input — treating as lossy, abstaining')
            return null
        }
        return merged
    }
    catch (err) {
        log.warn({ err, text: text.slice(0, 200) }, 'memory consolidator: merge response unparseable — abstaining')
        return null
    }
}
