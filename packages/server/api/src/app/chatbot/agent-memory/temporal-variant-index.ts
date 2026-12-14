import { apId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { embedManyViaRemoteBox } from './agent-memory-item-service'
import { annotateRelativeDates, relativePhrasesIn } from './temporal-annotate'

/**
 * Store the date-resolved form of a memory as a SEPARATE retrieval key, instead
 * of rewriting the memory itself.
 *
 * WHY THE FIRST ATTEMPT WAS NET-NEGATIVE
 *
 * Writing the resolution into `content` and re-embedding worked on the
 * questions it was aimed at and damaged everything else. Measured over 1531
 * questions:
 *
 *     category      n     better  worse    net
 *     temporal    320        60     44     +16
 *     multi-hop   281        83     62     +21
 *     open-domain  89        20     15      +5
 *     single-hop  841        82    132     -50   <- pure collateral
 *                                          ----
 *                                            -8
 *
 * +42 on the categories that ask about time, -50 on the ones that do not.
 * Appending "[dates: last night = June 19, 2022]" to a memory shifts its vector
 * for EVERY query, and for "what car does Evan drive" that text is noise. We
 * were taxing 841 questions to help 320.
 *
 * THE FIX IS DELIVERY, NOT THE RESOLUTION
 *
 * The memory keeps its original text and its original embedding. The
 * date-resolved variant lives here, and is consulted ONLY when the QUERY itself
 * carries a time expression — `parseTimeWindow()` already decides that on the
 * search path, so the gate costs nothing extra.
 *
 * Additive by construction: matches append to the candidate pool and never
 * reorder it. That property is why this can be net-positive at all. At 88.8%
 * accuracy roughly five times more affected questions are ALREADY CORRECT than
 * are wrong, so any arm that perturbs existing ranking has far more to lose
 * than to gain — which is exactly how a retrieval win of p=6e-13 (HyDE) still
 * came out negative in expectation.
 */

export function temporalVariantEnabled(): boolean {
    return process.env.AP_MEMORY_TEMPORAL_VARIANT === 'true'
}

/** Tag in `memory_query_index.generator`, so these rows are separable from doc2query's. */
export const TEMPORAL_GENERATOR = 'temporal-v1'

/**
 * How many variant rows one query may pull in. Small on purpose: every row here
 * competes in the same vector space, and the arm's whole value is that it adds
 * a few reachable memories rather than reshaping the page.
 */
export function temporalVariantTopN(): number {
    return Math.min(50, Math.max(1, Number(process.env.AP_MEMORY_TEMPORAL_VARIANT_TOP_N ?? 10)))
}

/**
 * Build variants for memories that do not have one yet.
 *
 * Paged by `offset` and the caller must advance it: the "already has a variant"
 * check cannot exclude a memory that never gets one — most memories have no
 * relative phrase at all — so an unpaged caller re-reads the same prefix
 * forever. That exact bug cost 299 wasted pages on the content-rewriting
 * version of this backfill.
 */
export async function backfillTemporalVariants(params: {
    platformId: string
    projectId: string | null
    brainId?: string | null
    limit?: number
    offset?: number
    dryRun?: boolean
    log: FastifyBaseLogger
}): Promise<{ scanned: number, built: number, nextOffset: number, done: boolean,
        samples: Array<{ original: string, variant: string }> }> {
    const { platformId, projectId, brainId, dryRun, log } = params
    const limit = Math.min(500, Math.max(1, params.limit ?? 100))
    const offset = Math.max(0, params.offset ?? 0)
    const ds = databaseConnection()

    const rows = await ds.query(
        `SELECT m."id", m."content", m."projectId", m."brainId", m."validFrom"
           FROM "clawdbot_memory_item" m
          WHERE m."platformId" = $1
            AND ($2::text IS NULL OR m."projectId" = $2)
            AND ($3::text IS NULL OR m."brainId" = $3)
            AND m."content" IS NOT NULL
            AND m."validFrom" IS NOT NULL
            AND NOT EXISTS (
                SELECT 1 FROM "memory_query_index" q
                 WHERE q."memoryId" = m."id" AND q."generator" = $6
            )
          ORDER BY m."id"
          LIMIT $4 OFFSET $5`,
        [platformId, projectId, brainId ?? null, limit, offset, TEMPORAL_GENERATOR],
    ) as Array<{ id: string, content: string, projectId: string | null,
        brainId: string | null, validFrom: string | Date }>

    const built: Array<{ id: string, projectId: string | null, brainId: string | null,
        original: string, variant: string }> = []
    for (const r of rows) {
        if (relativePhrasesIn(r.content).length === 0) continue
        const ref = r.validFrom instanceof Date ? r.validFrom : new Date(r.validFrom)
        const variant = await annotateRelativeDates(r.content, ref, log)
        // Nothing resolved means nothing to index. Notably true for "lately"
        // and "recently", which have no determinate value and must not be
        // given one.
        if (variant === r.content) continue
        built.push({ id: r.id, projectId: r.projectId, brainId: r.brainId,
            original: r.content, variant })
    }

    const samples = built.slice(0, 5).map((b) => ({
        original: b.original.slice(0, 130), variant: b.variant.slice(0, 190),
    }))
    if (dryRun) {
        return { scanned: rows.length, built: built.length,
            nextOffset: offset + rows.length, done: rows.length < limit, samples }
    }

    const url = process.env.AP_MEMORY_EMBED_URL
    if (built.length > 0 && !url) {
        // A variant row with no vector is unreachable, so writing the text
        // without embedding it would silently build a dead index.
        log.error('AP_MEMORY_EMBED_URL unset — refusing to write unembeddable variants')
        return { scanned: rows.length, built: 0, nextOffset: offset, done: false, samples }
    }

    let written = 0
    for (let i = 0; i < built.length; i += 32) {
        const batch = built.slice(i, i + 32)
        let vectors: Array<number[] | null> = []
        try {
            vectors = (await embedManyViaRemoteBox(url!, batch.map((b) => b.variant), log)) ?? []
        }
        catch (err) {
            log.warn({ err }, 'temporal variant: embedding batch failed')
            continue
        }
        if (vectors.length !== batch.length) {
            // Misalignment would attach one memory's vector to another's text.
            log.warn({ got: vectors.length, want: batch.length },
                'temporal variant: vector count mismatch, skipping batch')
            continue
        }
        for (let j = 0; j < batch.length; j++) {
            const vec = vectors[j]
            if (!vec) continue
            try {
                await ds.query(
                    `INSERT INTO "memory_query_index"
                       ("id","memoryId","platformId","projectId","brainId",
                        "question","embedding","generator")
                     VALUES ($1,$2,$3,$4,$5,$6,$7::vector,$8)`,
                    [apId(), batch[j].id, platformId, batch[j].projectId, batch[j].brainId,
                        batch[j].variant, `[${vec.join(',')}]`, TEMPORAL_GENERATOR],
                )
                written++
            }
            catch (err) {
                log.warn({ err, id: batch[j].id }, 'temporal variant: insert failed')
            }
        }
    }
    return { scanned: rows.length, built: written,
        nextOffset: offset + rows.length, done: rows.length < limit, samples }
}
