import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { litellmComplete } from '../../helper/llm/litellm'
import { embedManyViaRemoteBox } from './agent-memory-item-service'
import {
    doc2queryModel,
    doc2queryPerMemory,
    doc2queryPrompt,
    parseGeneratedQuestions,
    replaceQuestionsForMemory,
} from './query-index-service'

/**
 * Generate the doc2query index for memories that do not have one yet.
 *
 * IDEMPOTENT AND RESUMABLE, with the index table as its own ledger: selection
 * is "memories with no rows in memory_query_index", so an interrupted run picks
 * up exactly where it stopped and a completed run is a no-op. This is the same
 * shape as the dep-key backfill, and for the same reason — a separate ledger
 * table is one more thing that can disagree with reality.
 *
 * NOT A RE-INGEST. Generated questions are derived from `content`, so nothing
 * about any memory changes. Re-ingesting the source conversations would be
 * actively harmful: the extraction ledger suppresses duplicate imports, so it
 * would store nothing while reporting success.
 *
 * Call repeatedly until `done` is true.
 */
export async function backfillQueryIndex(params: {
    platformId: string
    projectId: string | null
    brainId?: string | null
    /** Regenerate rows that already exist (use after changing model or prompt). */
    reset?: boolean
    limit?: number
    log: FastifyBaseLogger
}): Promise<{ scanned: number, generated: number, questions: number, done: boolean }> {
    const { platformId, projectId, brainId, reset, log } = params
    const limit = Math.min(500, Math.max(1, params.limit ?? 100))
    const ds = databaseConnection()
    const n = doc2queryPerMemory()
    const model = doc2queryModel()

    if (reset) {
        // Scoped delete, never a bare TRUNCATE: this table is shared by every
        // brain in the platform and a regeneration for one must not empty
        // another's index.
        await ds.query(
            `DELETE FROM "memory_query_index"
              WHERE "platformId" = $1
                AND ($2::text IS NULL OR "projectId" = $2)
                AND ($3::text IS NULL OR "brainId" = $3)`,
            [platformId, projectId, brainId ?? null],
        )
    }

    const rows = await ds.query(
        `SELECT m."id", m."content", m."projectId", m."brainId"
           FROM "clawdbot_memory_item" m
          WHERE m."platformId" = $1
            AND ($2::text IS NULL OR m."projectId" = $2)
            AND ($3::text IS NULL OR m."brainId" = $3)
            AND m."content" IS NOT NULL
            AND length(m."content") >= 25
            AND NOT EXISTS (
                SELECT 1 FROM "memory_query_index" q WHERE q."memoryId" = m."id"
            )
          ORDER BY m."id"
          LIMIT $4`,
        [platformId, projectId, brainId ?? null, limit],
    ) as Array<{ id: string, content: string, projectId: string | null, brainId: string | null }>

    let generated = 0
    let questions = 0
    for (const row of rows) {
        let raw: string
        try {
            // Through the LiteLLM gateway, NOT a provider SDK directly: that is
            // where per-call spend is attributed to the Lago wallet. A backfill
            // is precisely the wrong place to bypass metering — it sweeps an
            // entire corpus, so an unmetered path here would be the largest
            // untracked LLM cost in the product.
            raw = await litellmComplete({
                log,
                systemPrompt: doc2queryPrompt(n),
                userPrompt: row.content,
                maxTokens: 512,
                temperature: 0.3,
                model,
                // Above the helper's 15s default: this runs per memory over a
                // whole corpus, and a timeout here silently drops that memory
                // from the index rather than failing loudly.
                timeoutMs: 30_000,
            })
        }
        catch (err) {
            // One memory failing must not abort the sweep — the next call
            // simply picks it up again, because the ledger is the index itself.
            log.warn({ err, memoryId: row.id }, 'doc2query generation failed for memory')
            continue
        }

        const qs = parseGeneratedQuestions(raw, n)
        if (qs.length === 0) continue

        // Embedded in ONE batched call rather than per question: the embed box
        // already takes a list, and a loop here would make a corpus backfill
        // bound by network round trips rather than by generation.
        // Per-item nullable: the box can fail one text without failing the batch.
        let vectors: Array<number[] | null> = []
        try {
            // The SAME embed box that fills clawdbot_memory_item.embedding, so
            // generated questions land in the identical 1024-dim space and can
            // actually be compared against the corpus.
            //
            // The generic provider path is wrong here twice over: with no
            // provider configured it raises ENTITY_NOT_FOUND, and when it does
            // work it returns 1536-dim OpenAI vectors that the vector(1024)
            // column rejects. This backfill hit both before the switch.
            const url = process.env.AP_MEMORY_EMBED_URL
            if (!url) {
                log.warn('doc2query: AP_MEMORY_EMBED_URL unset — cannot embed questions')
                break
            }
            vectors = (await embedManyViaRemoteBox(url, qs, log)) ?? []
        }
        catch (err) {
            log.warn({ err, memoryId: row.id }, 'doc2query embedding failed for memory')
            continue
        }
        if (vectors.length !== qs.length) {
            // Misaligned vectors would attach one question's embedding to
            // another's text and silently corrupt the index. Refuse.
            log.warn({ memoryId: row.id, got: vectors.length, want: qs.length },
                'doc2query embedding count mismatch — skipping memory')
            continue
        }

        const written = await replaceQuestionsForMemory({
            memoryId: row.id,
            platformId,
            projectId: row.projectId,
            brainId: row.brainId,
            // Positional map, and replaceQuestionsForMemory drops any entry
            // whose embedding is null — a question indexed without a vector is
            // unreachable, and pairing it with a NEIGHBOUR's vector would be
            // worse: it would silently make one memory retrievable by another
            // memory's question.
            questions: qs.map((q, i) => ({ question: q, embedding: vectors[i] ?? null })),
            generator: model,
            log,
        })
        if (written > 0) {
            generated++
            questions += written
        }
    }

    return { scanned: rows.length, generated, questions, done: rows.length < limit }
}
