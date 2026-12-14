/**
 * Repair entities whose canonical name was never normalised.
 *
 * `canonicaliseEntityName` now runs on the write path, but every entity created
 * before it existed is still fragmented. Measured on the LOCOMO QA corpus:
 * "John" was ~90 separate per-date entities — "[2023-01-20] John",
 * "[2023-02-04] John" — with NO undated node at all, each carrying a single
 * edge instead of one node carrying ninety. Every subject-anchored feature
 * degrades to noise against that shape, which is why the subject-enumeration
 * arm measured null on both LOCOMO and LongMemEval.
 *
 * Two repairs, both idempotent:
 *
 *   MERGE  "[2023-01-20] John" -> "John". Edges are repointed to the surviving
 *          entity and the fragment is retired via `supersededById`, so the old
 *          id still resolves and provenance is not destroyed.
 *   RETIRE names that carry no entity at all ('_______', '[]', '0'). 22% of the
 *          QA catalogue. Each is a row, a billable subject, and — worst — a
 *          candidate the resolver can match a real mention against.
 *
 * Deliberately NOT a migration. It rewrites tenant data and can run for a long
 * time on a large project, so it is an explicit, resumable, per-project
 * operation with a `dryRun` — the same shape as the dep-KG backfill next door.
 */
import { MemoryEntityType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { canonicaliseEntityName } from './memory-graph-service'

export type EntityCanonicalisationResult = {
    /**
     * CANDIDATE entities examined this pass — rows matching the SQL filter, not
     * the whole catalogue. `done` is derived from this against `limit`.
     */
    scanned: number
    /** Fragments folded into a surviving canonical entity. */
    merged: number
    /** Entities that survived and absorbed at least one fragment. */
    survivors: number
    /** Junk entities retired (name carried no letters). */
    junkRetired: number
    /** memory_edge rows repointed from a fragment to its survivor. */
    edgesRepointed: number
    /** Fragments that were already canonical — nothing to do. */
    alreadyClean: number
    failed: number
    /** False when `limit` cut the pass short; call again to continue. */
    done: boolean
}

type EntityRow = {
    id: string
    canonicalName: string
    type: string
    projectId: string | null
    aliases: string[] | null
}

export async function backfillEntityCanonicalisation(params: {
    projectId: string
    platformId: string
    limit?: number
    dryRun?: boolean
    log: FastifyBaseLogger
}): Promise<EntityCanonicalisationResult> {
    const { projectId, platformId, log } = params
    const limit = Math.max(1, Math.min(params.limit ?? 1000, 50_000))
    const dryRun = params.dryRun ?? false

    const ds = databaseConnection()
    const res: EntityCanonicalisationResult = {
        scanned: 0, merged: 0, survivors: 0, junkRetired: 0,
        edgesRepointed: 0, alreadyClean: 0, failed: 0, done: false,
    }

    // Only live entities, and only ones that PLAUSIBLY need work.
    //
    // The candidate filter is not an optimisation — without it this never
    // converges. The scan is ordered by `created` and already-canonical rows
    // stay live forever, so a project whose oldest N entities are all clean
    // re-scans those same N on every pass and never reaches the fragments. The
    // first real run scanned 2,000 rows and reported 1,998 already clean while
    // ~90 "John" fragments sat untouched further down.
    //
    // Deliberately a SUPERSET of what canonicaliseEntityName actually changes:
    // SQL decides only what to LOOK at, the TS function remains the single
    // source of truth for what a canonical name is. A row that matches here but
    // needs no change just counts as alreadyClean.
    const rows = await ds.query(
        `SELECT "id", "canonicalName", "type", "projectId", "aliases"
           FROM "memory_entity"
          WHERE "platformId" = $1
            AND ("projectId" IS NULL OR "projectId" = $2)
            AND "supersededById" IS NULL
            AND ("validTo" IS NULL OR "validTo" > now())
            AND (
                    -- leading ISO date, bracketed or bare
                    "canonicalName" ~ '^[[:space:]]*(\\[[[:space:]]*[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{4}-[0-9]{2}-[0-9]{2})'
                    -- no letter anywhere: junk like '_______', '[]', '0'
                 OR "canonicalName" !~ '[[:alpha:]]'
                    -- whitespace we would trim or collapse
                 OR "canonicalName" <> btrim("canonicalName")
                 OR "canonicalName" ~ '[[:space:]]{2,}'
                    -- wrapping punctuation we would strip
                 OR "canonicalName" ~ '^[[:punct:]]'
                 OR "canonicalName" ~ '[[:punct:]]$'
                    -- zero-width / soft-hyphen characters that make two
                    -- identical names compare unequal
                 OR "canonicalName" ~ E'[\\u00ad\\u200b\\u200c\\u200d\\ufeff]'
                )
          ORDER BY "created" ASC
          LIMIT $3`,
        [platformId, projectId, limit],
    ) as EntityRow[]
    res.scanned = rows.length
    res.done = rows.length < limit

    // Survivor lookup is keyed by (type, lower(name)) — the same identity
    // resolveEntity uses. Merging across types would collapse the PERSON "Mercury"
    // into the CONCEPT "Mercury".
    // U+0000 as the delimiter: it cannot occur in a type or a canonical name,
    // so no pair of distinct (type, name) can collide on one key. Written as an
    // ESCAPE, never as a literal byte — a raw NUL makes git treat the whole file
    // as binary and the diff becomes unreviewable.
    const key = (type: string, name: string) => `${type}\u0000${name.toLowerCase()}`
    const survivorByKey = new Map<string, string>()
    for (const r of rows) {
        const clean = canonicaliseEntityName(r.canonicalName)
        if (clean !== null && clean === r.canonicalName) {
            survivorByKey.set(key(r.type, clean), r.id)
        }
    }

    for (const r of rows) {
        try {
            const clean = canonicaliseEntityName(r.canonicalName)

            if (clean === null) {
                // Junk. Retire rather than DELETE: an edge may still reference
                // it, and a hard delete would either cascade real facts away or
                // fail on the FK.
                if (!dryRun) {
                    await ds.query(
                        `UPDATE "memory_entity" SET "validTo" = now(), "updated" = now()
                          WHERE "id" = $1 AND "validTo" IS NULL`,
                        [r.id],
                    )
                }
                res.junkRetired++
                continue
            }

            if (clean === r.canonicalName) {
                res.alreadyClean++
                continue
            }

            // Find or elect the survivor for the cleaned name.
            const k = key(r.type, clean)
            let survivorId = survivorByKey.get(k)

            if (survivorId === undefined) {
                const existing = await ds.query(
                    `SELECT "id" FROM "memory_entity"
                      WHERE "platformId" = $1
                        AND ("projectId" IS NULL OR "projectId" = $2)
                        AND "type" = $3
                        AND LOWER("canonicalName") = LOWER($4)
                        AND "supersededById" IS NULL
                        AND ("validTo" IS NULL OR "validTo" > now())
                      ORDER BY "created" ASC
                      LIMIT 1`,
                    [platformId, projectId, r.type, clean],
                ) as Array<{ id: string }>
                survivorId = existing[0]?.id
            }

            if (survivorId === undefined) {
                // No undated node exists — which was the common case for "John".
                // Promote THIS fragment to be the survivor by renaming it in
                // place. Cheaper and safer than creating a new entity: its edges
                // are already attached and its id keeps resolving.
                if (!dryRun) {
                    await ds.query(
                        `UPDATE "memory_entity"
                            SET "canonicalName" = $2, "updated" = now()
                          WHERE "id" = $1`,
                        [r.id, clean],
                    )
                }
                survivorByKey.set(k, r.id)
                res.survivors++
                continue
            }

            if (survivorId === r.id) {
                res.alreadyClean++
                continue
            }

            // Repoint both ends. An edge can reference the fragment as subject
            // OR as object, and missing the object side would leave half the
            // graph pointing at a retired node.
            if (!dryRun) {
                const s = await ds.query(
                    `UPDATE "memory_edge" SET "subjectId" = $2, "updated" = now()
                      WHERE "subjectId" = $1`,
                    [r.id, survivorId],
                )
                const o = await ds.query(
                    `UPDATE "memory_edge" SET "objectId" = $2, "updated" = now()
                      WHERE "objectId" = $1`,
                    [r.id, survivorId],
                )
                res.edgesRepointed += rowCount(s) + rowCount(o)

                // Keep the fragment's own name as an alias on the survivor, so a
                // future mention of the raw string still resolves.
                await ds.query(
                    `UPDATE "memory_entity"
                        SET "aliases" = (
                                SELECT ARRAY(SELECT DISTINCT unnest("aliases" || $2::text[]))
                                  FROM "memory_entity" WHERE "id" = $1
                            ),
                            "updated" = now()
                      WHERE "id" = $1`,
                    [survivorId, [r.canonicalName, ...(r.aliases ?? [])]],
                )

                // Retire the fragment, pointing at its survivor. `supersededById`
                // is the existing convention, so the old id still resolves and
                // provenance survives.
                await ds.query(
                    `UPDATE "memory_entity"
                        SET "supersededById" = $2, "validTo" = now(), "updated" = now()
                      WHERE "id" = $1`,
                    [r.id, survivorId],
                )
            }
            res.merged++
        }
        catch (err) {
            res.failed++
            log.warn({ err, entityId: r.id, name: r.canonicalName },
                'entity canonicalisation: entity failed')
        }
    }

    log.info({ projectId, dryRun, ...res }, 'entity canonicalisation backfill pass complete')
    return res
}

/** TypeORM returns the affected count differently per driver; normalise it. */
function rowCount(result: unknown): number {
    if (Array.isArray(result) && typeof result[1] === 'number') return result[1]
    return 0
}

/** Re-exported so the controller can type its response without importing the enum. */
export type { MemoryEntityType }
