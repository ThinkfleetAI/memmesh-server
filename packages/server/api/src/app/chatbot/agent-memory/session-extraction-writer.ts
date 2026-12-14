import { MemoryEntityType, MemoryScope } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { memoryGraphService } from './memory-graph-service'
import {
    extractSession,
    loadSessions,
    sessionExtractionEnabled,
    type ExtractedEntity,
    type ExtractedFact,
} from './session-extraction-service'

/**
 * Write session-extracted facts into the graph.
 *
 * The extraction itself is proven on the case this architecture was reasoned
 * from. A turn reading only
 *
 *     "I've been playing for a month now, it's been tough but fun."
 *
 * produced `John --has_been_playing_for--> drums [2022-02]`, which is the gold
 * answer to "when did John resume playing drums" — a fact requiring the
 * referent resolved from an earlier turn, the relative date resolved against
 * the session date, and attachment to the turn that states it. It also kept
 * two drummers apart in the same conversation:
 *
 *     t2  James --started_learning--> drums     [2022-03-24]
 *     t5  John  --has_been_playing_for--> drums [2022-02]
 *
 * Nothing per-turn can do that.
 *
 * TAGGED AND REVERSIBLE
 *
 * Edges carry metadata.source = 'session-llm' so they are separable from the
 * extraction path's and from spaCy's, re-derivable when the prompt improves,
 * and removable without touching anything else. Every backfill in this codebase
 * that lacked that property became impossible to correct in place — the
 * dependency-derived edges needed a reset added before a known-bad corpus could
 * be repaired.
 */

export const SESSION_EDGE_SOURCE = 'session-llm'

/** Map the model's type string onto the entity enum, defaulting conservatively. */
function toEntityType(t: string): MemoryEntityType {
    const known: Record<string, MemoryEntityType> = {
        person: MemoryEntityType.PERSON,
        org: MemoryEntityType.ORG,
        location: MemoryEntityType.LOCATION,
        event: MemoryEntityType.EVENT,
        product: MemoryEntityType.PRODUCT,
        concept: MemoryEntityType.CONCEPT,
        document: MemoryEntityType.DOCUMENT,
    }
    return known[t] ?? MemoryEntityType.CONCEPT
}

export type SessionWriteResult = {
    sessionsAvailable: number
    nextSessionOffset: number
    done: boolean
    sessionsProcessed: number
    entitiesWritten: number
    factsWritten: number
    isaEdges: number
    skippedFacts: number
    failed: number
}

/**
 * `isa` becomes a real edge, not just a field.
 *
 * A description mentioning "car" only helps if something embeds it; an `isa`
 * EDGE is queryable — "what does the caller know that is a car" is a graph
 * question. This is the relation behind the largest measured retrieval gap:
 * questions whose gold we never retrieve share a lexical key with it 43% of the
 * time versus 80% for the ones we answer, and the misses are instance-of
 * relations ("car" vs "prius") that no thesaurus contains.
 */
const ISA_PREDICATE = 'isa'

export async function writeSessionExtractions(params: {
    platformId: string
    projectId: string | null
    brainId: string
    sessionLimit?: number
    /**
     * Index of the first session to process.
     *
     * REQUIRED for a corpus of any size: each session is one LLM call over a
     * whole conversation, and 31 sessions in one request exceeded the ingress
     * timeout and returned 502 with the work half-done. sessionLimit alone
     * always takes the FIRST n, so a retry redoes the same sessions and
     * duplicates their edges.
     *
     * The response returns `nextSessionOffset`; pass it back.
     */
    sessionOffset?: number
    memoryLimit?: number
    /** Remove this writer's prior edges for the brain before writing. */
    reset?: boolean
    /**
     * Only process sessions with no extracted facts yet. Required for the
     * scheduled sweep -- otherwise every cycle re-extracts the whole history at
     * one LLM call per session, which is real money on someone else's bill.
     */
    onlyUnprocessed?: boolean
    log: FastifyBaseLogger
}): Promise<SessionWriteResult> {
    const { platformId, projectId, brainId, reset, log } = params

    // OFF MEANS OFF.
    //
    // `sessionExtractionEnabled()` existed, read AP_MEMORY_SESSION_EXTRACT, was
    // exported -- and was called by NOTHING. The flag read `false` in QA while
    // this writer ran across ten brains and wrote 4,129 LLM-extracted facts,
    // because the admin endpoint reaches the writer directly and the writer
    // never asked.
    //
    // A feature flag that does not gate its feature is worse than no flag: it
    // reports a state the system does not honour, and anyone reading the config
    // to answer "are we calling an LLM on ingest?" gets the wrong answer.
    //
    // This is the LLM's only route into the write path, so the check belongs
    // here rather than in each caller -- the scheduled sweep, the admin
    // endpoint, and anything added later all pass through it.
    if (!sessionExtractionEnabled()) {
        log.info({ brainId },
            'session extraction is disabled (AP_MEMORY_SESSION_EXTRACT) — nothing written')
        return {
            sessionsAvailable: 0, nextSessionOffset: 0, done: true,
            sessionsProcessed: 0, entitiesWritten: 0, factsWritten: 0,
            isaEdges: 0, skippedFacts: 0, failed: 0,
        }
    }

    const ds = databaseConnection()
    const graph = memoryGraphService(log)
    const res: SessionWriteResult = {
        sessionsAvailable: 0, nextSessionOffset: 0, done: false,
        sessionsProcessed: 0, entitiesWritten: 0, factsWritten: 0,
        isaEdges: 0, skippedFacts: 0, failed: 0,
    }

    // Only on the first page: a reset on page two would delete what page one
    // just wrote, which is how a paged destructive backfill silently produces
    // only its final page.
    if (reset && (params.sessionOffset ?? 0) === 0) {
        // Only this writer's edges, scoped to this brain. The extraction path's
        // and spaCy's edges are separate populations.
        await ds.query(
            `DELETE FROM "memory_edge" e
              USING "clawdbot_memory_item" m
              WHERE e."sourceMemoryId" = m."id"
                AND e."metadata"->>'source' = $1
                AND m."brainId" = $2`,
            [SESSION_EDGE_SOURCE, brainId],
        )
    }

    const sessions = await loadSessions({
        platformId, projectId, brainId, limit: params.memoryLimit,
        onlyUnprocessed: params.onlyUnprocessed,
    })
    const offset = Math.max(0, params.sessionOffset ?? 0)
    const take = sessions.slice(offset, offset + (params.sessionLimit ?? sessions.length))
    res.sessionsAvailable = sessions.length

    // Entity resolution repeats heavily — the same speaker appears in every
    // session — so resolve each name once for the whole run.
    const entityCache = new Map<string, string | null>()

    async function resolve(name: string, type: MemoryEntityType,
        description?: string): Promise<string | null> {
        // U+0000 delimiter: it cannot occur in a type or a name, so no two
        // distinct (type, name) pairs collide on one key. Written as an
        // ESCAPE, never a literal byte - a raw NUL makes git classify the
        // whole file as binary, so the diff renders unreviewable and plain
        // grep silently matches nothing. This file shipped as 'Bin 10427
        // bytes' in its first PR for exactly that reason.
        const key = `${type}\u0000${name.toLowerCase()}`
        const hit = entityCache.get(key)
        if (hit !== undefined) return hit
        try {
            // resolveEntity takes no brainId: entities dedup PER PROJECT by
            // design — "edges are per-brain; entities dedup per project" — and
            // that shared tier is what general brains are built on.
            const e = await graph.resolveEntity({
                platformId, projectId,
                name, type, scope: MemoryScope.PROJECT,
                createIfMissing: true,
            })
            const id = e?.id ?? null
            // Description is not a resolveEntity parameter, so fill it
            // separately — and only when the row has none, so a later session
            // cannot overwrite an earlier description with a worse one. 0% of
            // entities carry one today; this is what starts populating the
            // tier the general-brain spec depends on.
            if (id && description) {
                await ds.query(
                    `UPDATE "memory_entity"
                        SET "description" = $2
                      WHERE "id" = $1
                        AND ("description" IS NULL OR "description" = '')`,
                    [id, description],
                )
            }
            entityCache.set(key, id)
            return id
        }
        catch (err) {
            log.warn({ err, name }, 'session write: entity resolve failed')
            entityCache.set(key, null)
            return null
        }
    }

    /**
     * Facts the graph already holds about the people in this session.
     *
     * Scoped to the SPEAKERS: we cannot know a session's subjects before
     * extracting it, but the speakers are who the session is mostly about, and
     * they are already on the memory rows. Ordered newest-first so a capped
     * background is the most recent state rather than an arbitrary slice --
     * "Caroline now works at X" matters more than what she did a year ago.
     *
     * Facts from THIS session are excluded: on a re-run they would be fed back
     * as background and the model would decline to re-extract what it is being
     * asked to extract.
     */
    async function priorFactsFor(sessionDate: string): Promise<string[]> {
        try {
            const rows = await ds.query(
                `SELECT DISTINCT
                        s."canonicalName" || ' ' || replace(ed."predicate", '_', ' ')
                        || ' ' || COALESCE(o."canonicalName", ed."objectLiteral")
                        || COALESCE(' [' || (ed."metadata"->>'eventDate') || ']', '') AS fact,
                        ed."created" AS created
                   FROM "memory_edge" ed
                   JOIN "clawdbot_memory_item" mi ON mi."id" = ed."sourceMemoryId"
                   JOIN "memory_entity" s ON s."id" = ed."subjectId"
                        AND s."supersededById" IS NULL
                   LEFT JOIN "memory_entity" o ON o."id" = ed."objectId"
                  WHERE mi."brainId" = $1
                    AND ed."metadata"->>'source' = $2
                    AND ed."predicate" <> 'isa'
                    AND to_char(mi."validFrom", 'YYYY-MM-DD') <> $3
                    AND COALESCE(o."canonicalName", ed."objectLiteral") IS NOT NULL
                  ORDER BY ed."created" DESC
                  LIMIT 60`,
                [brainId, SESSION_EDGE_SOURCE, sessionDate],
            ) as Array<{ fact: string }>
            return rows.map((r) => r.fact).filter((f) => f && f.length < 160)
        }
        catch (err) {
            // Background is an improvement, not a requirement: extraction still
            // works without it, exactly as it did before.
            log.warn({ err, sessionDate }, 'session write: prior-fact lookup failed')
            return []
        }
    }

    for (const session of take) {
        const extracted = await extractSession({
            turns: session.turns, sessionDate: session.sessionDate, log,
            priorFacts: await priorFactsFor(session.sessionDate),
        })
        res.sessionsProcessed++

        // Entities first: facts reference them, and resolving during the fact
        // loop would resolve the same name repeatedly per session.
        const byName = new Map<string, ExtractedEntity>()
        for (const e of extracted.entities) byName.set(e.name.toLowerCase(), e)
        for (const e of extracted.entities) {
            const id = await resolve(e.name, toEntityType(e.type), e.description)
            if (id) res.entitiesWritten++
            // `isa` as an edge, so the class relation is queryable rather than
            // only embeddable. Attached to the first turn of the session: it is
            // a property of the entity, not of any one statement.
            if (id && e.isa) {
                const classId = await resolve(e.isa, MemoryEntityType.CONCEPT)
                if (classId && classId !== id) {
                    try {
                        await graph.createEdge({
                            platformId, projectId,
                            subjectId: id, predicate: ISA_PREDICATE, objectId: classId,
                            sourceMemoryId: session.turns[0]?.id,
                            scope: MemoryScope.PROJECT,
                            metadata: { source: SESSION_EDGE_SOURCE },
                        })
                        res.isaEdges++
                    }
                    catch (err) {
                        log.warn({ err, name: e.name }, 'session write: isa edge failed')
                    }
                }
            }
        }

        for (const f of extracted.facts as ExtractedFact[]) {
            // A fact whose turn index is out of range cannot be attributed, and
            // an edge with no source memory is unreachable from the memory it
            // describes.
            const src = extracted.turnIds[f.turn]
            if (!src) { res.skippedFacts++; continue }
            const subjType = toEntityType(byName.get(f.subject.toLowerCase())?.type ?? 'concept')
            const subjId = await resolve(f.subject, subjType)
            if (!subjId) { res.skippedFacts++; continue }
            const objEnt = byName.get(f.object.toLowerCase())
            const objId = objEnt
                ? await resolve(f.object, toEntityType(objEnt.type))
                : null
            try {
                await graph.createEdge({
                    platformId, projectId,
                    subjectId: subjId,
                    predicate: f.predicate,
                    // Prefer a resolved entity so the edge is traversable;
                    // fall back to a literal so a fact about something we did
                    // not mint an entity for is still recorded.
                    objectId: objId ?? undefined,
                    objectLiteral: objId ? undefined : f.object,
                    sourceMemoryId: src,
                    scope: MemoryScope.PROJECT,
                    // The resolved event date, when the model determined one.
                    // This is the half that answers "when" — the drums fact is
                    // only useful because it carries 2022-02.
                    validFrom: f.date ? normaliseDate(f.date) : undefined,
                    metadata: {
                        source: SESSION_EDGE_SOURCE,
                        sessionDate: session.sessionDate,
                        // The grain the model actually resolved. validFrom
                        // cannot carry it: normaliseDate maps "2022-02" onto
                        // 2022-02-01, so a month-grain fact is indistinguishable
                        // from one about the first of the month. The fact
                        // renderer needs the difference to avoid asserting a day
                        // the conversation never stated.
                        ...(f.date ? { eventDate: f.date } : {}),
                    },
                })
                res.factsWritten++
            }
            catch (err) {
                log.warn({ err, subject: f.subject }, 'session write: edge failed')
                res.failed++
            }
        }
    }
    res.nextSessionOffset = offset + take.length
    res.done = res.nextSessionOffset >= sessions.length
    return res
}

/**
 * Accept the grains the prompt asks for — YYYY-MM-DD and YYYY-MM — and reject
 * anything else rather than letting an unparseable string reach a timestamp
 * column. A month-grain date becomes the first of that month, which is the
 * conventional reading and is what the answerer will quote.
 */
export function normaliseDate(d: string): string | undefined {
    const s = d.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00:00.000Z`
    if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01T00:00:00.000Z`
    if (/^\d{4}$/.test(s)) return `${s}-01-01T00:00:00.000Z`
    return undefined
}
