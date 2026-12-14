/**
 * Backfill the dependency-key columns for memories that already exist.
 *
 * WHY A BACKFILL AND NOT A RE-INGEST
 *
 * `depSp` / `depPo` / `depPredicates` / `depNouns` / `kgTerms` are DERIVED from
 * `content`. Nothing about the memory itself changes, so re-ingesting the source
 * conversations would be both wasteful and wrong: the extraction ledger
 * suppresses duplicate imports, so a re-ingest stores nothing while reporting
 * success — an empty result that looks like a clean run. Parse what is already
 * stored and UPDATE in place.
 *
 * This is also why the columns are nullable and additive. A row that has not
 * been backfilled simply contributes no boost; it is never wrong, only
 * un-improved. That means the backfill can run incrementally, be interrupted,
 * and resume, without leaving search in an inconsistent state.
 *
 * SPEAKER RESOLUTION
 *
 * Memory subjects are 77.5% pronouns while question subjects are 9.1%, so
 * without resolving first person the subject half of every key fails to match.
 * The speaker is carried in the `[2022-01-23] Joanna:` turn prefix, which the
 * sidecar parses itself — so nothing needs to be threaded through here, but it
 * is the reason the sidecar is given raw `content` rather than a cleaned body.
 */

import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { isDepParseConfigured, parseDepKeysBatch } from './dep-parse-client'
import { parseSpeaker } from './memory-axes'

/**
 * Rows per round trip. Large enough that the batch endpoint's `nlp.pipe` is
 * worth using, small enough that one failed batch costs little and that the
 * scaled request timeout stays sane.
 */
const BATCH = 100

export type BackfillResult = {
    scanned: number
    updated: number
    failed: number
    done: boolean
}

/**
 * Parse and store keys for up to `limit` memories that do not yet have them.
 *
 * Selects on `"depPredicates" IS NULL` rather than tracking progress in a
 * separate table: the column itself is the ledger, so an interrupted run
 * resumes exactly where it stopped and a re-run is idempotent.
 */
export async function backfillDepKeys(params: {
    projectId?: string
    limit?: number
    /**
     * Clear the columns first, so every memory is re-parsed.
     *
     * Needed whenever the PARSER changes, not just when rows are missing. The
     * columns are their own ledger — selection is `depPredicates IS NULL` — so
     * after a parser fix every row still looks done and a re-run is a silent
     * no-op. That is the right default (idempotent, resumable) and exactly
     * wrong after a change like removing light verbs from the stopword list,
     * where the stored keys are complete but computed by the old rules.
     */
    reset?: boolean
    /**
     * Restrict both the reset and the sweep to one brain.
     *
     * Without it `reset` is a project-wide destructive UPDATE: it NULLs the
     * dependency columns on every memory in the project — 182k rows here — and
     * every one then has to be re-parsed through the sidecar before the KG
     * boost, the KG fetch arm and the dep-derived graph work again.
     *
     * Repairing one conversation should not require rebuilding a corpus.
     */
    brainId?: string | null
    log: FastifyBaseLogger
}): Promise<BackfillResult> {
    const { projectId, brainId, log } = params
    const limit = Math.max(1, Math.min(params.limit ?? 1000, 50_000))

    if (!isDepParseConfigured()) {
        log.warn('dep-parse is not configured — backfill is a no-op')
        return { scanned: 0, updated: 0, failed: 0, done: true }
    }

    const ds = databaseConnection()
    if (params.reset === true) {
        const res = await ds.query(
            `UPDATE "clawdbot_memory_item"
                SET "depSp" = NULL, "depPo" = NULL,
                    "depPredicates" = NULL, "depNouns" = NULL
              WHERE ($1::text IS NULL OR "projectId" = $1)
                AND ($2::text IS NULL OR "brainId" = $2)`,
            [projectId ?? null, brainId ?? null],
        )
        void res
        log.warn({ projectId, brainId },
            'dep keys cleared — every matching memory will be re-parsed')
    }
    let scanned = 0
    let updated = 0
    let failed = 0

    while (scanned < limit) {
        const take = Math.min(BATCH, limit - scanned)
        const rows = await ds.query(
            `SELECT "id", "content"
             FROM "clawdbot_memory_item"
             WHERE "depPredicates" IS NULL
               AND "content" IS NOT NULL
               ${projectId ? 'AND "projectId" = $2' : ''}
               ${brainId ? `AND "brainId" = $${projectId ? 3 : 2}` : ''}
             ORDER BY "created" DESC
             LIMIT $1`,
            brainId
                ? (projectId ? [take, projectId, brainId] : [take, brainId])
                : (projectId ? [take, projectId] : [take]),
        ) as Array<{ id: string, content: string }>

        if (rows.length === 0) {
            return { scanned, updated, failed, done: true }
        }
        scanned += rows.length

        // Pass the SPEAKER. Without it the subject side of every key collapses
        // to a pronoun: memory subjects are 77.5% pronouns, and the parser's
        // own notes record that supplying the speaker took subject+verb match
        // rate from 7.8% to 44.3%.
        //
        // Visible in the graph built from these keys — a corpus parsed without
        // speakers renders facts like "you win win", "much happen happen",
        // "john play play", where the subject is a pronoun and the object
        // duplicates the verb. The write path was fixed separately; this
        // backfill is what produced every key in the existing corpus.
        const parsed = await parseDepKeysBatch(
            rows.map((r) => r.content),
            log,
            rows.map((r) => parseSpeaker(r.content) ?? undefined),
        )
        if (parsed == null) {
            // The client already logged. Stop rather than spin: if the sidecar
            // is down, the next batch will fail identically and a tight retry
            // loop against a struggling service makes the outage worse.
            failed += rows.length
            return { scanned, updated, failed, done: false }
        }

        // One statement per batch, not one UPDATE per row: a 5,866-memory
        // corpus would otherwise be 5,866 round trips, and this has to survive
        // a corpus of millions.
        //
        // Carried as jsonb rather than parallel arrays because each row holds
        // ARRAYS of keys. `unnest($1::text[], $2::text[][])` looks like it would
        // work and does not — Postgres flattens a multi-dimensional array, so
        // every row would receive the concatenation of all rows' keys.
        // `jsonb_to_recordset` keeps one record per memory, and each field is
        // rebuilt into text[] on the way in.
        const payload = rows.map((r, i) => ({
            id: r.id,
            sp: parsed[i].sp,
            po: parsed[i].po,
            // Always a non-null array, even when empty: NULL is the "not yet
            // parsed" sentinel the SELECT above filters on, so writing NULL for
            // a memory with no extractable verbs would re-parse it forever.
            preds: parsed[i].predicates,
            nouns: parsed[i].nouns,
        }))
        await ds.query(
            `UPDATE "clawdbot_memory_item" AS m
             SET "depSp"         = ARRAY(SELECT jsonb_array_elements_text(v.sp)),
                 "depPo"         = ARRAY(SELECT jsonb_array_elements_text(v.po)),
                 "depPredicates" = ARRAY(SELECT jsonb_array_elements_text(v.preds)),
                 "depNouns"      = ARRAY(SELECT jsonb_array_elements_text(v.nouns))
             FROM jsonb_to_recordset($1::jsonb)
                  AS v(id text, sp jsonb, po jsonb, preds jsonb, nouns jsonb)
             WHERE m."id" = v.id`,
            [JSON.stringify(payload)],
        )
        updated += rows.length

        if (rows.length < take) {
            return { scanned, updated, failed, done: true }
        }
    }

    return { scanned, updated, failed, done: false }
}

/**
 * Recompute per-key document frequencies for a project.
 *
 * The IDF path in `search` reads these; without them it falls back to the
 * hand-set class weights, which measured worse (all@3 −27, all@5 −19 against
 * IDF on 1,961 questions). So this is not optional maintenance — it is what
 * makes the better scoring path available at all.
 *
 * Recomputed wholesale rather than incremented per write. df only matters as a
 * ratio against corpus size, so it tolerates being minutes stale, and a full
 * recompute is one aggregate over columns that are already GIN-indexed. Trying
 * to keep it exact on every write would put a hot-path cost on the write side to
 * buy precision the scoring cannot use.
 *
 * Safe to run repeatedly and concurrently with reads: the delete and insert are
 * one statement pair inside the caller's transaction, and a search that lands
 * mid-refresh simply sees the previous generation.
 */
export async function refreshDepKeyStats(params: {
    projectId: string
    log: FastifyBaseLogger
}): Promise<{ keys: number }> {
    const ds = databaseConnection()
    const { projectId, log } = params

    // One pass per key class. `kind` is kept so a future scorer can weight
    // classes differently on top of IDF without re-deriving which is which.
    const KINDS: Array<[string, string]> = [
        ['po', 'depPo'],
        ['sp', 'depSp'],
        ['pred', 'depPredicates'],
        ['noun', 'depNouns'],
    ]
    for (const [kind, column] of KINDS) {
        await ds.query(
            'DELETE FROM "memory_dep_key_stats" WHERE "projectId" = $1 AND "kind" = $2',
            [projectId, kind],
        )
        const res = await ds.query(
            `INSERT INTO "memory_dep_key_stats" ("projectId", "kind", "key", "df")
             SELECT $1::varchar(21), $2::varchar(16), k, COUNT(*)::int
             FROM "clawdbot_memory_item" m,
                  LATERAL unnest(m."${column}") AS k
             WHERE m."projectId" = $1::varchar(21) AND m."${column}" IS NOT NULL
             GROUP BY k`,
            [projectId, kind],
        )
        void res
    }
    const [{ c }] = await ds.query(
        'SELECT COUNT(*)::int AS c FROM "memory_dep_key_stats" WHERE "projectId" = $1',
        [projectId],
    ) as Array<{ c: number }>
    log.info({ projectId, keys: c }, 'dep key stats refreshed')
    return { keys: c }
}
