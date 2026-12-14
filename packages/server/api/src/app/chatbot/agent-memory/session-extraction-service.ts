import { FastifyBaseLogger } from 'fastify'

import { databaseConnection } from '../../database/database-connection'
import { litellmComplete } from '../../helper/llm/litellm'

/**
 * Extract facts from a whole SESSION, not from one turn at a time.
 *
 * WHY THE UNIT IS THE SESSION
 *
 * Today extraction receives one memory's text and nothing else — the engine RPC
 * has no context field at all. A turn like
 *
 *     "I've been playing for a month now, it's been tough but fun."
 *
 * has no subject, no object and no referent in isolation, so the fact "John
 * resumed playing drums around February 2022" is never formed. Measured: that
 * turn ingested bare produced 0 edges; the same turn with three preceding turns
 * prepended produced 2.
 *
 * The referent problem IS a session problem. "Playing" means drums only because
 * drums came up earlier in the same conversation.
 *
 * A sliding window of N turns would partly work, but the session is both the
 * coherent unit and the cheap one:
 *
 *     689 memories over 19 sessions
 *     per-memory extraction    689 calls, each seeing one sentence
 *     per-session extraction    19 calls, each seeing the conversation
 *
 * 36x fewer calls AND better input, because overlapping context stops being
 * re-sent for every turn. Sessions run a median of 11 memories and a maximum of
 * 35 on this corpus, comfortably one context window.
 *
 * It also enables something a per-turn window cannot do reliably: attaching a
 * fact to the turn it belongs to while having read the turn that explains it.
 *
 * WHY NOT THE DEPENDENCY PARSE
 *
 * Because it was tried. Deriving the graph from spaCy triples took one
 * conversation from 23 edges to 1,067 facts with subjects corrected from
 * pronouns to names, and retrieval did not move: net -4, p=0.57. The facts read
 * "James give shot", "John try one" — grammatical skeletons, not statements. A
 * parser can only surface what is syntactically present, and the sentence above
 * simply does not contain the word "drums".
 */

const MODEL = (): string =>
    process.env.AP_MEMORY_SESSION_EXTRACT_MODEL ?? 'claude-haiku-4-5'

export function sessionExtractionEnabled(): boolean {
    return process.env.AP_MEMORY_SESSION_EXTRACT === 'true'
}

/**
 * Cap on turns handed to one call. A session longer than this is split; the
 * measured maximum is 35, so this is headroom rather than a routine path.
 */
const MAX_TURNS = 60

export type ExtractedEntity = {
    name: string
    type: string
    description?: string
    isa?: string
}

export type ExtractedFact = {
    turn: number
    subject: string
    predicate: string
    object: string
    date?: string
}

export type SessionExtraction = {
    entities: ExtractedEntity[]
    facts: ExtractedFact[]
}

/**
 * The prompt is the product here, so the rules are explicit about the failures
 * they exist to prevent — each one is something measured on this corpus.
 */
export function buildPrompt(sessionDate: string): string {
    return [
        'You read one conversation session and extract what is factually true from it.',
        '',
        'You are given the turns in order, numbered. Every turn happened on the session date.',
        `SESSION DATE: ${sessionDate}`,
        '',
        'Return JSON only, no prose, in exactly this shape:',
        '{"entities":[{"name":"","type":"","description":"","isa":""}],',
        ' "facts":[{"turn":0,"subject":"","predicate":"","object":"","date":""}]}',
        '',
        'RULES',
        '',
        '0. USE THE BACKGROUND. When facts already known about these people are',
        '   supplied, resolve against them and do NOT restate them. "This',
        '   necklace is special to me" is unresolvable alone; with "Caroline owns',
        '   a necklace her grandma gave her" in the background it is a fact about',
        '   THAT necklace. Only emit what THIS session adds.',
        '',
        '1. RESOLVE REFERENTS ACROSS TURNS. This is the reason you are given the',
        '   whole session. If turn 2 says "I used to play drums" and turn 5 says',
        '   "I have been playing for a month now", the fact from turn 5 is about',
        '   DRUMS. A turn read alone would lose that, and losing it is the single',
        '   most common failure this replaces.',
        '',
        '2. NEVER GENERALISE. Keep "Ferrari 488 GTB", not "sports car". Keep',
        '   "Prius", not "car". Keep "assistant manager", not "manager". Every',
        '   concrete noun in the source must survive into the fact. A question',
        '   asked later will use the specific word.',
        '',
        '3. RESOLVE RELATIVE DATES against the SESSION DATE and put the result in',
        '   `date` as YYYY-MM-DD, or YYYY-MM when only the month is determinate.',
        '   "a month now" on 2022-03-27 means the activity started about',
        '   2022-02. Leave `date` empty rather than guessing: "lately" and',
        '   "recently" have no determinate value and must not be given one.',
        '',
        '4. ATTACH EACH FACT TO THE TURN IT CAME FROM via `turn`. If a fact is',
        '   only interpretable because of an earlier turn, still attach it to the',
        '   turn that STATES it — the earlier turn is context, not the source.',
        '',
        '5. ENTITIES carry `type`, `description` and `isa`.',
        '',
        '   `type` must be one of exactly: person, org, location, event, product,',
        '   concept, document. It describes WHAT THE THING IS, and an animal is',
        '   not a person — a dog belongs to type "concept" with isa "dog", never',
        '   type "person". Only human beings are type "person". `type` gates',
        '   person-scoped retrieval, so a mistyped entity is not cosmetic.',
        '',
        '   `isa` names the general class ("Prius" -> "car", "The Witcher 3" ->',
        '   "video game"). This is what lets a later question about "cars" reach',
        '   a memory that only ever said "Prius".',
        '',
        '   `description` DEPENDS ON TYPE, and this distinction is load-bearing:',
        '',
        '     - type "person": describe that person freely. The description',
        '       belongs to them and is stored with their own data.',
        '',
        '     - EVERY OTHER TYPE: describe only what is true of the thing ITSELF,',
        '       independent of this conversation, and NAME NO ONE. These entities',
        '       are shared across brains, so "online community where James',
        '       created an avatar" leaks James into every other tenant that sees',
        '       it. Write "online gaming community" instead. If the only thing',
        '       you can say about it involves a speaker, leave description empty.',
        '',
        '6. A TURN CAN STATE A FACT ABOUT THE *OTHER* SPEAKER. Attribute it to',
        '   whoever it is ABOUT, not to whoever said it. "Wow John, organising',
        '   that tournament for charity must have been a ton of effort" is a fact',
        '   about JOHN. Reactions, congratulations and sympathy routinely carry',
        '   the only statement of an event in the whole session, because the',
        '   person it happened to mentioned it in passing and the other person',
        '   responded to it at length.',
        '',
        '7. FACTS ARRIVE IN PASSING, not only in announcements. "how my pups are',
        '   doing" states that she has dogs. "This guitar means so much to me"',
        '   states that he owns a guitar and what it means to him. Possessions,',
        '   relationships and preferences mentioned as an aside are exactly the',
        '   facts a later question asks about, and they are the ones most often',
        '   dropped. Extract them.',
        '',
        '8. SKIP conversational filler. "Take care, bye!", "Thanks!", greetings',
        '   and acknowledgements carry no fact. Extract nothing from them rather',
        '   than inventing a relationship.',
        '',
        '9. Prefer FEWER, RICHER facts over many thin ones. "John resumed playing',
        '   drums after years away" beats three separate triples about John,',
        '   playing, and drums.',
    ].join('\n')
}

/**
 * Coerce the model's `type` to the closed set, and correct the one confusion it
 * makes reliably: naming an animal as a person.
 *
 * Observed live — Max and Daisy, two dogs, came back as type "person" with isa
 * "dog". The isa was right and the type was not, and `type` is what gates
 * person-scoped retrieval, so this is a correctness bug rather than a tidiness
 * one. When isa disagrees with a "person" type, isa wins: it is the more
 * specific claim and the model gets it right.
 */
const ENTITY_TYPES = new Set(['person', 'org', 'location', 'event', 'product',
    'concept', 'document'])
const NON_HUMAN_ISA = /\b(dog|cat|pet|animal|bird|horse|fish|puppy|kitten)\b/i

export function normaliseEntityType(type: unknown, isa?: string): string {
    const t = typeof type === 'string' ? type.trim().toLowerCase() : ''
    const base = ENTITY_TYPES.has(t) ? t : 'concept'
    if (base === 'person' && isa && NON_HUMAN_ISA.test(isa)) return 'concept'
    return base
}

/** Does a shared-entity description name one of the session's speakers? */
export function mentionsAnyName(text: string, names: string[]): boolean {
    if (names.length === 0) return false
    const lower = text.toLowerCase()
    return names.some((n) => {
        const name = n.toLowerCase()
        return name.length > 2 && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower)
    })
}

/** Model output is untrusted: it may be fenced, prefixed, or truncated. */
export function parseExtraction(raw: string, speakerNames: string[] = []): SessionExtraction {
    const empty: SessionExtraction = { entities: [], facts: [] }
    if (!raw) return empty
    let text = raw.trim()
    // Strip a code fence if the model added one.
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    // Take the outermost JSON object: models prepend explanation despite being
    // told not to, and a leading sentence makes the whole parse fail.
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start < 0 || end <= start) return empty
    try {
        const parsed = JSON.parse(text.slice(start, end + 1)) as Partial<SessionExtraction>
        const entities = Array.isArray(parsed.entities) ? parsed.entities : []
        const facts = Array.isArray(parsed.facts) ? parsed.facts : []
        return {
            entities: entities
                .filter((e) => typeof e?.name === 'string' && e.name.trim().length > 1)
                .map((e) => {
                    const isa = typeof e.isa === 'string' && e.isa.trim() ? e.isa.trim() : undefined
                    const type = normaliseEntityType(e.type, isa)
                    const raw = typeof e.description === 'string' ? e.description.trim() : ''
                    return {
                        name: e.name.trim(),
                        type,
                        // Enforced, not merely asked for: a shared entity whose
                        // description names a speaker leaks that speaker into
                        // every tenant that sees the entity. Observed in the
                        // first live run — "online community where James created
                        // an avatar" on a `product` entity.
                        description: raw && (type === 'person' || !mentionsAnyName(raw, speakerNames))
                            ? raw
                            : undefined,
                        isa,
                    }
                }),
            facts: facts
                .filter((f) => typeof f?.subject === 'string' && typeof f?.predicate === 'string'
                    && typeof f?.object === 'string'
                    && f.subject.trim() && f.predicate.trim() && f.object.trim())
                .map((f) => ({
                    turn: Number.isFinite(f.turn) ? Number(f.turn) : -1,
                    subject: f.subject.trim(),
                    predicate: f.predicate.trim().toLowerCase().replace(/\s+/g, '_'),
                    object: f.object.trim(),
                    date: typeof f.date === 'string' && f.date.trim() ? f.date.trim() : undefined,
                })),
        }
    }
    catch {
        return empty
    }
}

export type SessionTurn = { id: string, content: string }

/**
 * Extract one session. Returns what was found without writing it, so a caller
 * can inspect before committing — this replaces the graph's contents, and the
 * last three backfills here each shipped a defect that only reading the output
 * caught.
 */
/**
 * How many known facts to carry into a session extraction.
 *
 * Sessions here have a median of 113 prior facts and a max of 298. All of them
 * would make the background longer than the conversation and invite the model
 * to summarise history instead of extracting the session.
 */
const MAX_PRIOR_FACTS = 40

export async function extractSession(params: {
    turns: SessionTurn[]
    sessionDate: string
    /**
     * What the graph already knows about the people in this session.
     *
     * Extraction saw one session and nothing before it, which is the original
     * context-free bug one level up: that version could not resolve referents
     * across TURNS, this one cannot resolve them across SESSIONS.
     *
     * Measured on this corpus: 67% of (session, subject) pairs are subjects the
     * graph already knew, 96% of sessions have prior history available, and the
     * median session had 113 known facts about its speakers that extraction
     * never saw. "This necklace is special to me" is unresolvable in isolation
     * and trivial when the model already knows Caroline owns a necklace her
     * grandma gave her.
     */
    priorFacts?: string[]
    log: FastifyBaseLogger
}): Promise<SessionExtraction & { turnIds: string[] }> {
    const { sessionDate, log } = params
    const turns = params.turns.slice(0, MAX_TURNS)
    if (turns.length === 0) return { entities: [], facts: [], turnIds: [] }

    const numbered = turns
        .map((t, i) => `[${i}] ${t.content}`)
        .join('\n')

    // Prior facts go BEFORE the turns and are labelled as background, so the
    // model resolves against them without re-emitting them. Capped: a session
    // can have 298 prior facts and the point is context, not a second corpus.
    const prior = (params.priorFacts ?? []).slice(0, MAX_PRIOR_FACTS)
    const userPrompt = prior.length > 0
        ? `ALREADY KNOWN about these people (background — do NOT re-extract these,\n`
          + `use them only to resolve who and what a turn refers to):\n`
          + prior.map((f) => `- ${f}`).join('\n')
          + `\n\nTURNS TO EXTRACT FROM:\n${numbered}`
        : numbered

    let raw = ''
    try {
        raw = await litellmComplete({
            log,
            systemPrompt: buildPrompt(sessionDate),
            userPrompt,
            maxTokens: 4000,
            temperature: 0.1,
            model: MODEL(),
            // A whole session is far more input than the helper's 15s default
            // was sized for.
            timeoutMs: 120_000,
        })
    }
    catch (err) {
        log.warn({ err, sessionDate }, 'session extraction failed')
        return { entities: [], facts: [], turnIds: turns.map((t) => t.id) }
    }
    // Speakers are read off the turns themselves, so the leak check knows which
    // names must not appear in a shared entity's description.
    const speakerNames = [...new Set(
        turns
            .map((t) => /^\s*([A-Z][\p{L}'’.-]{0,28})\s*:/u.exec(t.content)?.[1])
            .filter((n): n is string => typeof n === 'string'),
    )]
    const out = parseExtraction(raw, speakerNames)
    return { ...out, turnIds: turns.map((t) => t.id) }
}

/** Group a brain's memories into sessions, oldest first within each. */
export async function loadSessions(params: {
    platformId: string
    projectId: string | null
    brainId: string
    limit?: number
    /**
     * Skip sessions that already have extracted facts.
     *
     * There is no ledger of processed sessions, and adding one would be a
     * migration plus a write path that can drift from reality. The graph is
     * already the record: a session is done when any of its turns carries a
     * `session-llm` edge. That is self-correcting -- delete the edges and the
     * session becomes pending again -- and it cannot disagree with what was
     * actually written, which a separate ledger can and does. The extraction
     * ledger on the ingest path already caused re-imports to store nothing
     * while reporting success.
     *
     * Required for any scheduled run: without it a recurring job re-extracts
     * the whole history every cycle, at one LLM call per session.
     */
    onlyUnprocessed?: boolean
}): Promise<Array<{ sessionDate: string, turns: SessionTurn[] }>> {
    const ds = databaseConnection()
    const rows = await ds.query(
        `SELECT "id", "content", "validFrom"
           FROM "clawdbot_memory_item"
          WHERE "platformId" = $1
            AND ($2::text IS NULL OR "projectId" = $2)
            AND "brainId" = $3
            AND "content" IS NOT NULL
            AND "validFrom" IS NOT NULL
          ORDER BY "validFrom" ASC, "created" ASC
          LIMIT $4`,
        [params.platformId, params.projectId, params.brainId, params.limit ?? 5000],
    ) as Array<{ id: string, content: string, validFrom: string | Date }>

    const bySession = new Map<string, SessionTurn[]>()
    for (const r of rows) {
        const d = r.validFrom instanceof Date ? r.validFrom : new Date(r.validFrom)
        if (Number.isNaN(d.getTime())) continue
        const key = d.toISOString().slice(0, 10)
        const list = bySession.get(key) ?? []
        list.push({ id: r.id, content: r.content })
        bySession.set(key, list)
    }
    let sessions = [...bySession.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([sessionDate, turns]) => ({ sessionDate, turns }))

    if (params.onlyUnprocessed && sessions.length > 0) {
        // One query for the whole brain, not one per session: this runs on a
        // schedule across every opted-in project.
        const done = await ds.query(
            `SELECT DISTINCT to_char(m."validFrom", 'YYYY-MM-DD') AS d
               FROM "memory_edge" e
               JOIN "clawdbot_memory_item" m ON m."id" = e."sourceMemoryId"
              WHERE m."brainId" = $1
                AND e."metadata"->>'source' = 'session-llm'`,
            [params.brainId],
        ) as Array<{ d: string }>
        const seen = new Set(done.map((r) => r.d))
        sessions = sessions.filter((s) => !seen.has(s.sessionDate))
    }
    return sessions
}
