import { apId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { embedManyViaRemoteBox } from './agent-memory-item-service'
import { SESSION_EDGE_SOURCE } from './session-extraction-writer'

/**
 * Make the knowledge graph semantically searchable.
 *
 * THE PROBLEM
 *
 * An edge is `(subjectId, predicate, objectId | objectLiteral)`. There is no
 * natural-language form of it anywhere and no embedding, so the only way a
 * query can reach the graph is lexical overlap against the dependency-key
 * columns. That is why the KG fetch arm recovered gold for 4 questions out of
 * 400 while a simulation predicted 80.8%: the simulation measured whether KEYS
 * overlapped, and keys are words.
 *
 * Words are exactly what fails here. Parsing questions and their gold memories
 * through the same service that builds the index:
 *
 *     questions whose gold we DO retrieve      share a key 80% of the time
 *     questions whose gold we never retrieve   share a key 43% of the time
 *
 *     "What kind of car does Evan drive?"   query keys: car, drive, evan
 *                                            gold keys: get|prius, prius, family
 *
 * Right memory, disjoint keys. "car" is not "prius" in any string sense, and no
 * amount of tuning a lexical index fixes that.
 *
 * Both comparable systems store a natural-language FACT per edge and embed it —
 * Graphiti embeds `edge.fact` and cross-encodes against it; Mem0 stores a
 * 15-80 word fact as the memory itself. We store triples and embed nothing, so
 * our graph sits BESIDE the semantic index rather than inside it.
 *
 * WHAT THIS DOES
 *
 * Renders each live edge as a sentence and embeds it into the existing
 * secondary index, so graph facts can be matched BY MEANING and fused with
 * dense results.
 *
 * Deliberately a prototype shape: it synthesises the sentence from the triple
 * rather than requiring the engine to emit one. If matching on synthesised
 * sentences reaches gold that dense retrieval misses, the engine change (a real
 * `fact` field, written at extraction time with full conversational context) is
 * justified. If it does not, we have not spent a cross-repo project finding out.
 */

export function kgFactIndexEnabled(): boolean {
    return process.env.AP_MEMORY_KG_FACT_INDEX === 'true'
}

export const KG_FACT_GENERATOR = 'kg-fact-v1'

/**
 * Candidates this arm may contribute per search. Small: it appends to the
 * candidate pool, and that pool is what the reranker then has to sort.
 */
export function kgFactTopN(): number {
    return Math.min(50, Math.max(1, Number(process.env.AP_MEMORY_KG_FACT_TOP_N ?? 15)))
}

/**
 * Predicates that carry no information. These sit on nearly every memory —
 * measured across the corpus the classification axes have df close to N and
 * IDF close to 0.00 — so rendering them as facts would fill the index with
 * sentences that match everything and distinguish nothing.
 */
const USELESS_PREDICATES = new Set([
    'about', 'sentiment', 'topic_domain', 'speech_act', 'time_orientation',
    'mentions', 'relates_to',
    // Generic linking predicates. These dominate the LITERAL-object population
    // and say nothing: measured samples rendered as "ingredients involved item
    // egg whites", "art form involved item shelves", "apology involved item
    // Chad GPT". Embedding those puts noise into the index that competes with
    // real facts.
    'involved_item', 'involved_activity', 'involves', 'associated_with',
    'related_to', 'has_attribute', 'part_of',
])

/**
 * Entity-to-entity edges only, by default.
 *
 * The graph holds two very different populations, and mixing them was the
 * mistake. Sampling 1,200 entity-to-entity edges gives a clean predicate
 * distribution — participated_in 45%, likes 19%, visited 12%, created 12%,
 * family_of 7%, located_in 4%, works_at 1% — with zero generic predicates and
 * zero self-loops. Those render as real facts:
 *
 *     Joanna likes chocolate raspberry tart
 *     Melanie participated in charity race
 *
 * The literal-object population is roughly 87% of all edges and is where the
 * generic linking noise lives. Scanning both, real facts were outnumbered
 * about six to one and the index would have been mostly junk.
 *
 * Set AP_MEMORY_KG_FACT_LITERALS=true to include literal-object edges, which is
 * worth revisiting once extraction produces better ones.
 *
 * THAT CONDITION IS NOW MET, FOR ONE SOURCE
 *
 * Session-scoped extraction writes literal objects that are real facts, not
 * linking noise:
 *
 *     [2022-03-16] James --got_strikes_at--> bowling
 *     [2022-03-17] John  --signed_up_for--> programming class
 *
 * The first of those is verbatim the answer to "Which recreational activity was
 * James pursuing on March 16, 2022?", a question that is unretrievable at any
 * rank. Excluding it costs a gold answer we already hold.
 *
 * So the exclusion is scoped by SOURCE rather than lifted globally. The
 * dependency-derived population is unchanged and still excluded — it is the one
 * that renders "finger cross cross" and "Support mean mean", and it outnumbers
 * the good facts. The env flag still forces everything in for experiments.
 */
function includeLiteralObjects(): boolean {
    return process.env.AP_MEMORY_KG_FACT_LITERALS === 'true'
}

/** Sources whose literal objects are facts rather than linking noise. */
const TRUSTED_LITERAL_SOURCES = [SESSION_EDGE_SOURCE]

/**
 * Sources that must NEVER reach the semantic index.
 *
 * The dependency parser emits one edge per (subject, verb, object) triple it
 * finds, which is the right thing for a lexical key index and the wrong thing
 * for a sentence index. Rendered as facts they read:
 *
 *     salt serve serve          answer guess guess
 *     tag reuse reuse           approach work work
 *     John love love            finger cross cross
 *
 * They are also overwhelming: 513,247 of the 622,462 unindexed edges on this
 * estate — 82% — against 5,423 rows in the index today. Left in, the recurring
 * sweep would embed half a million of these, and the arm's 15-candidate budget
 * would be spent on them in every project.
 *
 * This is not a guess about quality. The dependency-derived graph was built,
 * indexed and measured on its own: 23 -> 1,067 facts, subjects corrected,
 * semantically indexed, and retrieval moved net -4 (p=0.57).
 *
 * The dep keys themselves stay exactly as they are — they feed the dep-boost
 * arm, which reads the COLUMNS and wants precisely this decomposition. Only
 * their rendering as sentences is excluded.
 *
 * ── REVISED ──────────────────────────────────────────────────────────────
 * That net -4 was measured on a degraded population, so the blanket exclusion
 * was aimed at the wrong target. On the benchmark corpus, 45.8% of subject|verb
 * keys find no matching verb|object and the writer fell back to
 * `object = predicate` — "John play play". Excluding the whole SOURCE to
 * suppress that rendering also removed 5,232 genuine triples, which is roughly
 * twice what the LLM pass produced on the same corpus.
 *
 * The writer now marks the fallback (`metadata.objectless`), so the exclusion
 * moves from the source to the artefact: objectless edges are skipped, real
 * dep triples are indexed and queryable. The -4 is worth re-measuring against
 * the corrected population — it was never a measurement of these facts.
 */
const EXCLUDED_FACT_SOURCES: string[] = []

/** `participated_in` reads as noise to an embedder; `participated in` does not. */
function humanise(predicate: string): string {
    return predicate.replace(/[_-]+/g, ' ').trim()
}

type EdgeRow = {
    id: string
    predicate: string
    subjectName: string | null
    objectName: string | null
    objectLiteral: string | null
    sourceMemoryId: string | null
    projectId: string | null
    brainId: string | null
    metadata: Record<string, unknown> | null
    validFrom: Date | null
    created: Date | null
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December']

/**
 * Put the event date INSIDE the sentence.
 *
 * An edge carries `validFrom`, and rendering dropped it. The consequence is
 * specific and was measured: session extraction resolved
 *
 *     John --has_been_playing_for--> drums   [2022-02]
 *
 * from a turn containing neither the word "drums" nor a date — the gold answer
 * to "When did John resume playing drums in his adulthood?" — and that question
 * remained unretrievable at any rank, because the indexed sentence read "John
 * has been playing for drums" with the date discarded. The one field that makes
 * the fact answer a "when" question was the field thrown away.
 *
 * GRAIN
 *
 * `metadata.eventDate` holds the string the model actually resolved, so a
 * month-grain fact reads "in February 2022" rather than asserting a day it
 * never claimed. normaliseDate maps YYYY-MM onto the first of the month, so
 * validFrom alone cannot tell "February 2022" from "1 February 2022".
 *
 * WHICH DATES ARE REAL
 *
 * createEdge defaults validFrom to now() when the caller passes none, so most
 * edges carry their own write date. Rendering that would stamp every fact in
 * the corpus with today and match every question asking about today. An edge
 * only gets a date phrase when it has an explicit eventDate, or when validFrom
 * predates `created` — that difference is only possible if a caller supplied
 * it deliberately.
 */
export function renderDate(e: EdgeRow): string {
    const raw = e.metadata?.eventDate
    if (typeof raw === 'string') {
        const s = raw.trim()
        let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
        if (m) return ` on ${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}`
        m = /^(\d{4})-(\d{2})$/.exec(s)
        if (m) return ` in ${MONTHS[+m[2] - 1]} ${m[1]}`
        m = /^(\d{4})$/.exec(s)
        if (m) return ` in ${m[1]}`
    }
    // Fallback for edges written before eventDate was recorded. A day earlier
    // than `created` is the conservative test: same-day means the default.
    const vf = e.validFrom
    const cr = e.created
    if (vf && cr && cr.getTime() - vf.getTime() > 24 * 60 * 60 * 1000) {
        return ` on ${MONTHS[vf.getUTCMonth()]} ${vf.getUTCDate()}, ${vf.getUTCFullYear()}`
    }
    return ''
}

/**
 * Render a triple as something an embedder can compare against a question.
 *
 * Returns null when the result would not be a fact: a missing subject or
 * object, or an object long enough to be a whole conversational turn rather
 * than a value. That last case is real — `objectLiteral` can hold an entire
 * turn, and one subject's enumeration once came back as 5,475 characters
 * opening "Absolutely Jon. I'm always here to cheer you on".
 */
export function renderFact(e: EdgeRow): string | null {
    if (!e.subjectName) return null
    if (USELESS_PREDICATES.has(e.predicate)) return null
    const object = (e.objectName ?? e.objectLiteral ?? '').trim()
    if (!object || object.length > 120) return null
    const sentence =
        `${e.subjectName} ${humanise(e.predicate)} ${object}${renderDate(e)}`.trim()
    return sentence.length >= 8 ? sentence : null
}

export async function backfillKgFactIndex(params: {
    platformId: string
    projectId: string | null
    brainId?: string | null
    limit?: number
    offset?: number
    dryRun?: boolean
    /**
     * 'rebuild'      clear this generator's rows for the scope, then re-render
     *                everything. What an operator wants after changing the
     *                renderer.
     * 'incremental'  add only what is missing, touch nothing that exists. What
     *                a recurring sweep needs — a rebuild on a schedule would
     *                delete a customer's working index every cycle and re-embed
     *                the whole corpus for nothing.
     */
    mode?: 'rebuild' | 'incremental'
    log: FastifyBaseLogger
}): Promise<{
        scanned: number
        indexed: number
        nextOffset: number
        done: boolean
        samples: string[]
    }> {
    const { platformId, projectId, brainId, dryRun, log } = params
    const limit = Math.min(1000, Math.max(1, params.limit ?? 200))
    const offset = Math.max(0, params.offset ?? 0)
    const ds = databaseConnection()

    // The insert below has no ON CONFLICT and does not check what is already
    // indexed, so running this backfill twice inserted a second copy of every
    // fact — 1,067 duplicates on one brain here, each one an extra candidate
    // competing for the same slots. Nothing errored and the counts looked
    // healthy, which is exactly why it has to be cleared rather than detected.
    //
    // Only on the first page, and only this generator: page two clearing what
    // page one wrote is how a paged destructive backfill ends up keeping just
    // its final page. Scoped to the same brain/project the scan below is
    // scoped to, so a brain-scoped rebuild cannot touch another brain.
    const mode = params.mode ?? 'rebuild'
    if (!dryRun && offset === 0 && mode === 'rebuild') {
        await ds.query(
            `DELETE FROM "memory_query_index"
              WHERE "generator" = $1
                AND ($2::text IS NULL OR "projectId" = $2)
                AND ($3::text IS NULL OR "brainId" = $3)`,
            [KG_FACT_GENERATOR, projectId, brainId ?? null],
        )
    }

    // Live edges only, with a resolvable subject and a memory to map back to.
    // Superseded entities are excluded explicitly: a merged-away entity is a
    // tombstone kept so old edge ids still resolve, and rendering its name
    // would index a fact about something that no longer exists. Reading those
    // tombstones as live has already produced two wrong diagnoses here.
    const rows = await ds.query(
        `SELECT e."id", e."predicate", e."objectLiteral", e."sourceMemoryId",
                e."metadata", e."validFrom", e."created",
                m."projectId", m."brainId",
                s."canonicalName" AS "subjectName",
                o."canonicalName" AS "objectName"
           FROM "memory_edge" e
           -- Tenancy comes from the SOURCE MEMORY, not the edge.
           --
           -- Edges carry NULL brainId: the column was added later and the
           -- engine does not set it. Two consequences, both measured. Scoping
           -- the scan by e."brainId" returned 0 rows for a brain with hundreds
           -- of memories. And writing index rows with the edge's NULL brainId
           -- would make them invisible to every brain-scoped search, because an
           -- equality test against NULL is false — the arm would be silently
           -- inert, which is the failure mode this project has hit repeatedly.
           --
           -- The memory has the right answer, and joining it also bounds the
           -- scan to memories the caller can see: an unscoped run over this
           -- project rendered "Hernando de Soto deployed to Florida" and
           -- "Neil Armstrong participated in launch" from unrelated corpora.
           JOIN "clawdbot_memory_item" m ON m."id" = e."sourceMemoryId"
           JOIN "memory_entity" s ON s."id" = e."subjectId"
                AND s."supersededById" IS NULL
           LEFT JOIN "memory_entity" o ON o."id" = e."objectId"
                AND o."supersededById" IS NULL
          WHERE e."platformId" = $1
            AND ($2::text IS NULL OR m."projectId" = $2)
            AND ($3::text IS NULL OR m."brainId" = $3)
            AND e."sourceMemoryId" IS NOT NULL
            AND (e."validTo" IS NULL OR e."validTo" > now())
            AND ($6::boolean
                 OR e."objectId" IS NOT NULL
                 OR e."metadata"->>'source' = ANY($7::text[]))
            AND (e."metadata"->>'source' IS NULL
                 OR NOT (e."metadata"->>'source' = ANY($8::text[])))
            -- Skip the writer's objectless fallback, whose literal object is a
            -- copy of the predicate and renders as "John play play". This is a
            -- rendering artefact, not a bad fact source, so it is excluded here
            -- rather than by blacklisting everything the writer produces.
            AND COALESCE((e."metadata"->>'objectless')::boolean, false) = false
          ORDER BY e."id"
          LIMIT $4 OFFSET $5`,
        [platformId, projectId, brainId ?? null, limit, offset,
            includeLiteralObjects(), TRUSTED_LITERAL_SOURCES, EXCLUDED_FACT_SOURCES],
    ) as EdgeRow[]

    // Dedup by sentence: many edges render identically ("Caroline likes
    // Melanie", extracted from six separate turns), and indexing each copy
    // would let one fact crowd out everything else in the candidate list.
    const seen = new Set<string>()
    const facts: Array<{
        memoryId: string
        projectId: string | null
        brainId: string | null
        fact: string
    }> = []
    for (const e of rows) {
        const fact = renderFact(e)
        if (!fact || !e.sourceMemoryId) continue
        const key = `${e.sourceMemoryId} ${fact.toLowerCase()}`
        if (seen.has(key)) continue
        seen.add(key)
        facts.push({
            memoryId: e.sourceMemoryId,
            projectId: e.projectId,
            brainId: e.brainId,
            fact,
        })
    }

    if (dryRun) {
        return {
            scanned: rows.length,
            indexed: facts.length,
            nextOffset: offset + rows.length,
            done: rows.length < limit,
            samples: facts.slice(0, 12).map((f) => f.fact),
        }
    }

    const url = process.env.AP_MEMORY_EMBED_URL
    if (facts.length > 0 && !url) {
        // A fact row with no vector is unreachable, so writing the text without
        // embedding it would silently build a dead index.
        log.error('AP_MEMORY_EMBED_URL unset — refusing to write unembeddable facts')
        return { scanned: rows.length, indexed: 0, nextOffset: offset, done: false, samples: [] }
    }

    let written = 0
    for (let i = 0; i < facts.length; i += 64) {
        const batch = facts.slice(i, i + 64)
        let vectors: Array<number[] | null> = []
        try {
            vectors = (await embedManyViaRemoteBox(url!, batch.map((b) => b.fact), log)) ?? []
        }
        catch (err) {
            log.warn({ err }, 'kg fact index: embedding batch failed')
            continue
        }
        if (vectors.length !== batch.length) {
            // Misalignment would attach one fact's vector to another's text.
            log.warn({ got: vectors.length, want: batch.length },
                'kg fact index: vector count mismatch, skipping batch')
            continue
        }
        for (let j = 0; j < batch.length; j++) {
            const vec = vectors[j]
            if (!vec) continue
            // Incremental mode inserts only what is absent. There is no unique
            // constraint on (memoryId, question, generator), so without this a
            // sweep would add a second copy of every fact it re-rendered, and
            // duplicates are invisible in the counts — the arm just quietly
            // starts spending its budget on the same fact twice.
            if (mode === 'incremental') {
                const dup = await ds.query(
                    `SELECT 1 FROM "memory_query_index"
                      WHERE "memoryId" = $1 AND "generator" = $2 AND "question" = $3
                      LIMIT 1`,
                    [batch[j].memoryId, KG_FACT_GENERATOR, batch[j].fact],
                ) as unknown[]
                if (dup.length > 0) continue
            }
            try {
                await ds.query(
                    `INSERT INTO "memory_query_index"
                       ("id","memoryId","platformId","projectId","brainId",
                        "question","embedding","generator")
                     VALUES ($1,$2,$3,$4,$5,$6,$7::vector,$8)`,
                    [apId(), batch[j].memoryId, platformId, batch[j].projectId,
                        batch[j].brainId, batch[j].fact, `[${vec.join(',')}]`,
                        KG_FACT_GENERATOR],
                )
                written++
            }
            catch (err) {
                log.warn({ err, memoryId: batch[j].memoryId }, 'kg fact index: insert failed')
            }
        }
    }

    return {
        scanned: rows.length,
        indexed: written,
        nextOffset: offset + rows.length,
        done: rows.length < limit,
        samples: facts.slice(0, 12).map((f) => f.fact),
    }
}
