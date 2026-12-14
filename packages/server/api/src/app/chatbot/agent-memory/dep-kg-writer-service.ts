/**
 * Write spaCy dependency triples into the KG as real `memory_edge` rows.
 *
 * WHY THIS EXISTS SEPARATELY FROM THE dep* COLUMNS
 *
 * The dep columns on `clawdbot_memory_item` make the keys fast to MATCH on the
 * search hot path (one GIN overlap, no join). They do not make them part of the
 * graph: `/graph/facets`, graph traversal, the KG canvas and the memories
 * list's subject/predicate slicing all read `memory_edge`, and none of them can
 * see a column. This writer closes that gap.
 *
 * WHAT IT FIXES
 *
 * Measured over ALL 46,052 edges once the facets endpoint was repaired, the KG
 * holds seventeen predicates — and five of them (`about`, `time_orientation`,
 * `topic_domain`, `speech_act`, `sentiment`) sit on essentially every memory,
 * so they carry no selectivity at all. The usable relational vocabulary is
 * about a dozen, dominated by `participated_in` / `likes` / `visited`.
 *
 * A dependency parse has no label list, so the verb IS the predicate: 599
 * predicates on the same corpus, with 92.2% of predicate keys selecting <=30
 * memories against 11.1% for the fixed schema.
 *
 * TWO DESIGN CHOICES WORTH THE WORDS
 *
 * 1. Objects are stored as `objectLiteral`, NOT as new entity rows. spaCy's
 *    objects are lemmas ("dog", "notebook", "paris"), and minting an entity for
 *    each would add ~1,200 lemma-level nodes beside GLiNER's typed entities and
 *    change what `memory_entity` means. The edge still carries the predicate and
 *    the object text, which is what the selectivity comes from.
 *
 * 2. Subjects RESOLVE AGAINST EXISTING ENTITIES FIRST. The whole point is
 *    linkage: if spaCy says `joanna|write` and GLiNER already minted a `person`
 *    named Joanna, the edge must hang off THAT node or the graph gains
 *    predicates while losing connectivity. Only when nothing matches is a
 *    `concept` entity created.
 *
 * Edges are tagged `metadata.source = 'spacy-dep'` so they can be told apart
 * from GLiNER's, re-derived when the parser improves, and retired without
 * touching the extraction path.
 */

import { MemoryEntityType, MemoryScope } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { isDepParseConfigured } from './dep-parse-client'
import { memoryGraphService } from './memory-graph-service'

const BATCH = 100

/** Marks edges this writer owns, so they are re-derivable and separable. */
export const DEP_EDGE_SOURCE = 'spacy-dep'

export type DepKgResult = {
    scanned: number
    edgesWritten: number
    entitiesCreated: number
    linkedToExisting: number
    /** Objects resolved to a real entity node — these are the edges that
     *  actually connect one memory to another. A literal object connects
     *  nothing, so this is the number that measures whether the graph gained
     *  traversable structure or just more strings. */
    objectsLinked: number
    failed: number
    done: boolean
}

/**
 * A lemma is only worth a subject node if it could plausibly name something.
 * Without this the graph fills with `thing`/`way`/`lot` nodes that match every
 * query and reintroduce exactly the zero-selectivity problem the seventeen-
 * predicate schema already has.
 */
const SUBJECT_MIN_LEN = 3

/**
 * A date `annotateRelativeDates` already resolved and wrote into the prose:
 * "I went to a support group yesterday (2023-05-07)".
 *
 * This is the EVENT date, not the session date, and that difference is the
 * whole point. A memory's `validFrom` is when the CONVERSATION happened; a turn
 * saying "yesterday" is a day off from it. Measured on the benchmark corpus,
 * dep edges carried no date at all while 110 of them sat on memories whose own
 * text already held a resolved one.
 */
const INLINE_EVENT_DATE = /\((\d{4}-\d{2}-\d{2})\)/g

/**
 * The single resolved event date for a memory, or null.
 *
 * ONLY when there is exactly one. A turn carrying several ("2023-06-02" and
 * "2020-06-09", the latter a mis-resolution) gives no basis for deciding which
 * of its triples belongs to which date, and stamping the wrong one is worse
 * than stamping none: an undated edge is merely unhelpful on a temporal
 * question, a misdated edge is confidently wrong.
 *
 * The session date is deliberately NOT a fallback, for the same reason — it
 * would date every relative reference to the day of the conversation. That
 * would have covered 501 more edges and made the temporal number worse.
 */
export function soleEventDate(content: string | null | undefined): string | null {
    const hits = [...String(content ?? '').matchAll(INLINE_EVENT_DATE)].map((m) => m[1])
    if (hits.length !== 1) return null
    const d = hits[0]
    // Reject anything that is not a real calendar date ("2023-02-30").
    const parsed = new Date(`${d}T00:00:00Z`)
    if (Number.isNaN(parsed.getTime())) return null
    return parsed.toISOString().slice(0, 10) === d ? d : null
}

export async function backfillDepKgEdges(params: {
    projectId: string
    platformId: string
    /**
     * Restrict the sweep to one brain.
     *
     * Without it the scan walks the whole project in `created DESC` order,
     * which on a 182k-memory project means a specific brain may not be reached
     * for hours — long enough that measuring the result on that brain is not
     * practical. Scoping turns an overnight sweep into a two-minute one.
     */
    brainId?: string | null
    /**
     * Delete this writer's existing edges before re-deriving.
     *
     * REQUIRED after the dependency keys change, because the NOT EXISTS ledger
     * makes the graph its own record of work done: a memory that already has
     * spacy-dep edges is skipped forever, so a corpus whose keys were derived
     * badly stays wrong. Keys parsed without a speaker produce edges like
     * "you win win" and "john play play", and no amount of re-running fixes
     * them without this.
     *
     * Scoped by the same projectId/brainId as the sweep — never a bare delete.
     */
    reset?: boolean
    limit?: number
    log: FastifyBaseLogger
}): Promise<DepKgResult> {
    const { projectId, platformId, brainId, reset, log } = params
    const limit = Math.max(1, Math.min(params.limit ?? 1000, 50_000))

    if (!isDepParseConfigured()) {
        log.warn('dep-parse not configured — KG edge backfill is a no-op')
        return { scanned: 0, edgesWritten: 0, entitiesCreated: 0, linkedToExisting: 0, objectsLinked: 0, failed: 0, done: true }
    }

    const ds = databaseConnection()
    const graph = memoryGraphService(log)

    if (reset) {
        // Only this writer's own edges, and only within the requested scope.
        // The extraction path's edges are a different population and must not
        // be touched by a dependency-key re-derivation.
        await ds.query(
            `DELETE FROM "memory_edge" e
              USING "clawdbot_memory_item" m
              WHERE e."sourceMemoryId" = m."id"
                AND e."metadata"->>'source' = $1
                AND m."projectId" = $2
                AND ($3::text IS NULL OR m."brainId" = $3)`,
            [DEP_EDGE_SOURCE, projectId, brainId ?? null],
        )
    }
    const res: DepKgResult = {
        scanned: 0, edgesWritten: 0, entitiesCreated: 0,
        linkedToExisting: 0, objectsLinked: 0, failed: 0, done: false,
    }

    // Entity lookups repeat heavily across a corpus — the same speaker is the
    // subject of hundreds of memories — so resolve each name once per run.
    const entityCache = new Map<string, string | null>()

    while (res.scanned < limit) {
        const take = Math.min(BATCH, limit - res.scanned)
        // `NOT EXISTS` against edges this writer owns is the ledger: an
        // interrupted run resumes, and a re-run is a no-op rather than a
        // duplicate-edge generator.
        // Read the keys from the dep* COLUMNS rather than re-parsing via the
        // sidecar. They are already populated by the dep backfill, so
        // re-parsing would pay a network round trip per batch to recompute
        // something we stored.
        //
        // `array_length(...) > 0` is load-bearing, not an optimisation. The
        // ledger is "no spacy-dep edge exists for this memory", so a memory with
        // NO extractable triples never acquires one, is re-offered forever, and
        // the scan never advances: a first run reported 40,000 scanned and 121
        // edges written, having handed back the same unprocessable window 79
        // times. Excluding key-less memories makes "offered" and "can produce an
        // edge" the same set.
        const rows = await ds.query(
            `SELECT m."id", m."depSp", m."depPo", m."content"
             FROM "clawdbot_memory_item" m
             WHERE m."projectId" = $2
               AND ($4::text IS NULL OR m."brainId" = $4)
               AND m."depSp" IS NOT NULL
               AND array_length(m."depSp", 1) > 0
               AND NOT EXISTS (
                   SELECT 1 FROM "memory_edge" e
                   WHERE e."sourceMemoryId" = m."id"
                     AND e."metadata"->>'source' = $3
               )
             ORDER BY m."created" DESC
             LIMIT $1`,
            [take, projectId, DEP_EDGE_SOURCE, brainId ?? null],
        ) as Array<{ id: string, depSp: string[] | null, depPo: string[] | null, content: string | null }>

        if (rows.length === 0) {
            res.done = true
            return res
        }
        res.scanned += rows.length

        for (const row of rows) {
            await writeDepEdgesForRow(row, {
                platformId, projectId, graph, entityCache, res, log,
            })
        }

        if (rows.length < take) {
            res.done = true
            return res
        }
    }

    return res
}

/**
 * Write one memory's dependency triples as edges.
 *
 * WHY THIS IS A FUNCTION AND NOT JUST THE SWEEP'S LOOP BODY
 *
 * Every typed edge in the corpus arrived via `backfillDepKgEdges` — a cron. The
 * write path stored the dep COLUMNS and stopped, so a freshly ingested memory
 * had a parse and no graph until a sweep happened to reach it. That made the
 * KG a function of when the cron last ran rather than of what was ingested, and
 * it is why inspecting the graph kept describing backfill residue instead of
 * the pipeline.
 *
 * Ingestion now calls this directly, so a turn that goes in comes out with its
 * structure queryable. The sweep keeps the identical logic and becomes what it
 * should always have been: a repair tool for rows written before this existed,
 * or whose keys were re-derived.
 */
export async function writeDepEdgesForRow(
    row: { id: string, depSp: string[] | null, depPo: string[] | null, content?: string | null },
    deps: {
        platformId: string
        projectId: string
        graph: ReturnType<typeof memoryGraphService>
        entityCache: Map<string, string | null>
        res: DepKgResult
        log: FastifyBaseLogger
    },
): Promise<void> {
    const { platformId, projectId, graph, entityCache, res, log } = deps
    const keys = { sp: row.depSp ?? [], po: row.depPo ?? [] }
    const eventDate = soleEventDate(row.content)
    for (const sp of keys.sp) {
        const [subject, predicate] = sp.split('|')
        if (!subject || !predicate || subject.length < SUBJECT_MIN_LEN) continue

        let subjectId = entityCache.get(subject)
        if (subjectId === undefined) {
            // Prefer an existing node of any type — linkage is the point.
            let found = null
            for (const t of [MemoryEntityType.PERSON, MemoryEntityType.ORG,
                MemoryEntityType.LOCATION, MemoryEntityType.PRODUCT,
                MemoryEntityType.EVENT, MemoryEntityType.CONCEPT]) {
                found = await graph.resolveEntity({
                    platformId, projectId, name: subject, type: t,
                    createIfMissing: false,
                })
                if (found) break
            }
            if (found) {
                res.linkedToExisting++
                subjectId = found.id
            }
            else {
                const made = await graph.resolveEntity({
                    platformId, projectId, name: subject,
                    type: MemoryEntityType.CONCEPT, createIfMissing: true,
                })
                if (made) res.entitiesCreated++
                subjectId = made?.id ?? null
            }
            entityCache.set(subject, subjectId)
        }
        if (!subjectId) continue

        // Object comes from the matching predicate|object key when there
        // is one; otherwise the edge records subject-verb with no object,
        // which is still a selective key (median 1 memory).
        //
        // MARK THAT CASE. `createEdge` demands exactly one of
        // objectId/objectLiteral, so an objectless edge has to put
        // SOMETHING in the literal, and that something is the predicate
        // — which renders as "John play play". Those sentences are why
        // the whole `spacy-dep` source was excluded from the fact index,
        // taking 5,232 genuine triples out of the queryable set to
        // suppress a rendering artefact on 46% of keys.
        //
        // The flag lets the two consumers diverge, which is what they
        // always wanted: the dep-boost arm reads subject+predicate and
        // does not care about the object, so it keeps every key; the
        // fact index renders sentences and skips exactly these.
        const po = keys.po.find((x) => x.startsWith(`${predicate}|`))
        const objectless = po == null
        const object = po ? po.slice(predicate.length + 1) : predicate

        // RESOLVE THE OBJECT TO AN ENTITY WHERE ONE ALREADY EXISTS.
        //
        // An `objectLiteral` is a string, not a node — two memories
        // whose objects are both "pottery" share nothing in the graph,
        // so traversal cannot get from one to the other. Linkage is the
        // whole point of putting these in the KG rather than leaving
        // them in the dep* columns, and a literal delivers none of it.
        //
        // Existing entities only, never created: minting a node per
        // lemma would add ~1,200 lemma-level nodes beside GLiNER's
        // typed entities and change what memory_entity means. So an
        // object that GLiNER already recognises becomes a real edge and
        // links; anything else falls back to a literal, which still
        // carries the predicate's selectivity.
        let objectId: string | undefined
        const objKey = `obj:${object}`
        let cachedObj = entityCache.get(objKey)
        if (cachedObj === undefined) {
            let found = null
            for (const t of [MemoryEntityType.PERSON, MemoryEntityType.ORG,
                MemoryEntityType.LOCATION, MemoryEntityType.PRODUCT,
                MemoryEntityType.EVENT, MemoryEntityType.CONCEPT]) {
                found = await graph.resolveEntity({
                    platformId, projectId, name: object, type: t,
                    createIfMissing: false,
                })
                if (found) break
            }
            cachedObj = found?.id ?? null
            entityCache.set(objKey, cachedObj)
        }
        if (cachedObj) {
            objectId = cachedObj
            res.objectsLinked++
        }

        try {
            await graph.createEdge({
                platformId, projectId,
                subjectId,
                predicate,
                // exactly one of these, enforced by createEdge
                ...(objectId ? { objectId } : { objectLiteral: object }),
                scope: MemoryScope.PROJECT,
                sourceMemoryId: row.id,
                metadata: {
                    source: DEP_EDGE_SOURCE,
                    ...(objectless ? { objectless: true } : {}),
                    ...(eventDate ? { eventDate } : {}),
                },
            } as never)
            res.edgesWritten++
        }
        catch (err) {
            // One bad triple must not abandon the batch; the ledger will
            // simply re-offer this memory on a later run.
            log.warn({ err, subject, predicate }, 'dep-kg: edge write failed')
            res.failed++
        }
    }
}

/**
 * Ingest-time entrypoint: wire ONE memory's freshly-parsed keys into the graph.
 *
 * Takes the keys the caller just computed rather than re-reading the row, so
 * the write path does not pay a round trip to fetch what it is holding.
 *
 * Best-effort by construction. A graph failure must never fail the memory
 * write — the row and its columns are already durable, and `backfillDepKgEdges`
 * re-offers any memory that has no `spacy-dep` edge, so a miss here is repaired
 * rather than lost. That is the same ledger the sweep has always used.
 */
export async function writeDepEdgesForMemory(
    row: { id: string, sp: string[] | null, po: string[] | null },
    log: FastifyBaseLogger,
): Promise<void> {
    if (!row.sp?.length) return
    try {
        const ds = databaseConnection()
        const scope = await ds.query(
            'SELECT "platformId", "projectId", "content" FROM "clawdbot_memory_item" WHERE "id" = $1',
            [row.id],
        ) as Array<{ platformId: string | null, projectId: string | null, content: string | null }>
        const platformId = scope[0]?.platformId
        const projectId = scope[0]?.projectId
        // Entity resolution is per-project, so an unscoped row would resolve
        // subjects against the wrong tenant's entities. Skip rather than guess.
        if (!platformId || !projectId) return

        const res: DepKgResult = {
            scanned: 1, edgesWritten: 0, entitiesCreated: 0,
            linkedToExisting: 0, objectsLinked: 0, failed: 0, done: true,
        }
        await writeDepEdgesForRow(
            // Content comes from the STORED row, not from the caller: the date
            // annotation is applied on the way in, so only the persisted text
            // carries the resolved "(2023-05-07)".
            { id: row.id, depSp: row.sp, depPo: row.po, content: scope[0]?.content },
            {
                platformId, projectId,
                graph: memoryGraphService(log),
                // Single memory: the cache exists to satisfy the shared
                // signature, not to span calls.
                entityCache: new Map<string, string | null>(),
                res, log,
            },
        )
    }
    catch (err) {
        log.warn({ err, memoryId: row.id }, 'dep-kg: ingest-time edge write failed — sweep will repair')
    }
}
