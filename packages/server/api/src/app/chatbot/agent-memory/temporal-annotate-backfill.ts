import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { embedManyViaRemoteBox, writeDepKeys } from './agent-memory-item-service'
import { annotateRelativeDates, relativePhrasesIn } from './temporal-annotate'

/**
 * Annotate existing memories with the absolute dates their relative phrases
 * refer to.
 *
 * Write-time annotation only helps memories written from now on. Every corpus
 * already in the store — including the one every benchmark number is measured
 * against — needs this pass.
 *
 * RE-EMBEDDING IS NOT OPTIONAL. Changing `content` without regenerating the
 * vector leaves the embedding describing the OLD text, so the retrieval half of
 * the fix silently does not happen and only the answering half lands. That
 * would look like a partial win and be impossible to attribute. Same for the
 * dependency keys, which are derived from content.
 *
 * Idempotent: `annotateRelativeDates` returns its input unchanged once the
 * annotation is present, and the selection below skips rows already carrying
 * one, so an interrupted run resumes and a finished run is a no-op.
 *
 * Scoped, never global: this rewrites stored text, and a bad run should be
 * confined to one brain rather than a platform.
 */
export async function backfillTemporalAnnotations(params: {
    platformId: string
    projectId: string | null
    brainId?: string | null
    limit?: number
    /**
     * Row offset. REQUIRED for termination, not a convenience.
     *
     * The "already annotated" filter only ever excludes rows that GOT an
     * annotation. A row with no relative phrase — or one Duckling declines to
     * resolve, which is 24% of them by design — is never annotated and so is
     * never excluded, and an unpaged query returns that same prefix forever.
     * Measured: 299 pages scanned, 6 rows annotated, the last 290 pages doing
     * nothing but re-reading the same first hundred rows.
     */
    offset?: number
    /** Report what WOULD change without writing. Run this first. */
    dryRun?: boolean
    /**
     * Strip existing annotations before re-annotating.
     *
     * REQUIRED after a resolver change, because the annotation is its own
     * ledger: a row already carrying `[dates: ...]` is skipped, so a corpus
     * annotated by a BUGGY resolver stays wrong forever otherwise. That is not
     * hypothetical — the first resolver wrote "a month now = March 27, 2022"
     * (the reference date restated) where the answer is February 2022.
     */
    reset?: boolean
    log: FastifyBaseLogger
}): Promise<{
        scanned: number
        annotated: number
        reembedded: number
        done: boolean
        nextOffset: number
        samples: Array<{ before: string, after: string }>
    }> {
    const { platformId, projectId, brainId, dryRun, reset, log } = params
    const limit = Math.min(500, Math.max(1, params.limit ?? 100))
    const offset = Math.max(0, params.offset ?? 0)
    const ds = databaseConnection()

    const rows = await ds.query(
        `SELECT "id", "content", "validFrom"
           FROM "clawdbot_memory_item"
          WHERE "platformId" = $1
            AND ($2::text IS NULL OR "projectId" = $2)
            AND ($3::text IS NULL OR "brainId" = $3)
            AND "content" IS NOT NULL
            AND "validFrom" IS NOT NULL
            AND ($6::boolean OR "content" NOT LIKE '%[dates:%')
          ORDER BY "id"
          LIMIT $4 OFFSET $5`,
        [platformId, projectId, brainId ?? null, limit, offset, reset === true],
    ) as Array<{ id: string, content: string, validFrom: string | Date }>

    const changed: Array<{ id: string, before: string, after: string }> = []
    for (const r of rows) {
        // Strip any prior annotation first, so a corpus written by an earlier
        // resolver is re-derived rather than skipped.
        const base = reset ? r.content.replace(/\s*\[dates:[^\]]*\]/g, '') : r.content
        // Cheap pre-filter so a corpus that is mostly absolute-dated does not
        // pay a Duckling round trip per row for nothing.
        if (relativePhrasesIn(base).length === 0) {
            // Reset still has work to do here: a row whose only annotation came
            // from a phrase we no longer resolve must lose it.
            if (reset && base !== r.content) changed.push({ id: r.id, before: r.content, after: base })
            continue
        }
        const ref = r.validFrom instanceof Date ? r.validFrom : new Date(r.validFrom)
        const after = await annotateRelativeDates(base, ref, log)
        if (after !== r.content) changed.push({ id: r.id, before: r.content, after })
    }

    const samples = changed.slice(0, 5).map((c) => ({
        before: c.before.slice(0, 160),
        after: c.after.slice(0, 220),
    }))
    if (dryRun) {
        return {
            scanned: rows.length,
            annotated: changed.length,
            reembedded: 0,
            done: rows.length < limit,
            nextOffset: offset + rows.length,
            samples,
        }
    }

    let reembedded = 0
    const url = process.env.AP_MEMORY_EMBED_URL
    if (changed.length > 0 && !url) {
        // Refuse rather than write half the change: content updated with a
        // stale vector is worse than no change, because retrieval would then
        // rank on text that no longer exists.
        log.error('AP_MEMORY_EMBED_URL unset — refusing to rewrite content without re-embedding')
        return {
            scanned: rows.length, annotated: 0, reembedded: 0, done: false,
            nextOffset: offset, samples,
        }
    }

    for (let i = 0; i < changed.length; i += 32) {
        const batch = changed.slice(i, i + 32)
        let vectors: Array<number[] | null> = []
        try {
            vectors = (await embedManyViaRemoteBox(url!, batch.map((c) => c.after), log)) ?? []
        }
        catch (err) {
            log.warn({ err }, 'temporal-annotate backfill: embedding batch failed, skipping it')
            continue
        }
        if (vectors.length !== batch.length) {
            log.warn({ got: vectors.length, want: batch.length },
                'temporal-annotate backfill: vector count mismatch, skipping batch')
            continue
        }
        for (let j = 0; j < batch.length; j++) {
            const vec = vectors[j]
            if (!vec) continue
            try {
                await ds.query(
                    `UPDATE "clawdbot_memory_item"
                        SET "content" = $2, "embedding" = $3::vector
                      WHERE "id" = $1`,
                    [batch[j].id, batch[j].after, `[${vec.join(',')}]`],
                )
                reembedded++
                // Dependency keys are derived from content too; leaving them
                // stale would mean the KG describes a sentence that no longer
                // exists.
                await writeDepKeys(batch[j].id, batch[j].after, log)
            }
            catch (err) {
                log.warn({ err, id: batch[j].id }, 'temporal-annotate backfill: row update failed')
            }
        }
    }

    return {
        scanned: rows.length,
        annotated: changed.length,
        reembedded,
        done: rows.length < limit,
        // Advance by rows SCANNED, not by rows changed: the unchanged ones are
        // exactly what the ledger cannot exclude.
        nextOffset: offset + rows.length,
        samples,
    }
}
