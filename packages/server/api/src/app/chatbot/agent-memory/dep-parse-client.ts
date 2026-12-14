/**
 * Client for the spaCy dependency-parse sidecar (`sidecars/spacy`).
 *
 * WHAT IT BUYS
 *
 * The deployed GLiNER2 relation head emits a FIXED nine-label schema and
 * force-fits anything outside it — `owns` becomes `created`, `participated_in`
 * gets invented, `family_of(Tilly, Tilly)` self-loops. With nine predicates only
 * 11.1% of predicate keys select <=30 memories (median 142, max 1459), and using
 * that graph as a retrieval boost measured monotonically HARMFUL: all@1 fell
 * 27.6% -> 14.3% as its weight rose.
 *
 * A dependency parse has no label list — the verb IS the predicate — so the
 * vocabulary is whatever the corpus contains: 599 predicates on the same data,
 * with 92.2% of predicate keys selecting <=30 memories. The identical boost
 * experiment on those keys reversed the sign, paired McNemar over 1,961
 * questions:
 *
 *     all@1  +69 questions   p = 1.2e-09
 *     all@5  +57             p = 3.5e-11
 *     all@10 +42             p = 1.6e-08
 *
 * WHY IT SCALES
 *
 * Parsing is O(1) per query — the match downstream is a GIN overlap, not a
 * per-candidate forward pass. The cross-encoder is O(candidates) on a GPU and
 * caps the system near 2.7 queries/second. This is the opposite cost curve.
 *
 * Fail-soft throughout, matching `reranker-client`: any outage, timeout or
 * misconfiguration resolves to `null` and search keeps its hybrid ordering.
 * A boost that cannot be computed must never fail a search.
 */

import http from 'http'
import https from 'https'
import axios from 'axios'
import { FastifyBaseLogger } from 'fastify'

const KEEP_ALIVE_MS = 30_000
const depHttpAgent = new http.Agent({ keepAlive: true, keepAliveMsecs: KEEP_ALIVE_MS, maxSockets: 16 })
const depHttpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: KEEP_ALIVE_MS, maxSockets: 16 })

const DEP_URL = (): string | undefined => process.env.MEMORY_DEP_PARSE_URL?.trim() || undefined

/** Master switch — off unless BOTH the flag is set and a URL is configured. */
export function isDepParseConfigured(): boolean {
    return process.env.AP_MEMORY_DEP_BOOST_ENABLED === 'true' && DEP_URL() != null
}

/**
 * Weight applied to the dependency-key match when folded into `similarity`.
 *
 * 0.10 is the measured optimum, not a guess: swept at 0.02 / 0.05 / 0.10 / 0.20
 * over 1,973 questions, all@1 went 28.5 / 29.7 / 30.9 / 32.0 / 30.9. It rises to
 * 0.10 and falls back by 0.20, so the peak is interior and this sits on it.
 */
export function depBoostWeight(): number {
    const raw = Number(process.env.AP_MEMORY_DEP_BOOST_WEIGHT ?? 0.10)
    return Number.isFinite(raw) && raw >= 0 ? raw : 0.10
}

/**
 * Per-request timeout. Generous relative to the work (a parse of one short
 * query is single-digit milliseconds) because the failure this guards against
 * is a saturated pod, and the reranker taught us that a timeout set inside the
 * idle-to-loaded spread turns "busy" into "silently disabled".
 */
function depTimeoutMs(): number {
    const raw = Number(process.env.AP_MEMORY_DEP_TIMEOUT_MS ?? 2_000)
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 2_000
}

export type DepKeys = {
    /** "subject|predicate" pairs from nsubj/ROOT */
    sp: string[]
    /** "predicate|object" pairs from ROOT/dobj|pobj */
    po: string[]
    /** bare verb lemmas */
    predicates: string[]
    /** noun and noun-chunk-root lemmas */
    nouns: string[]
}

const EMPTY: DepKeys = { sp: [], po: [], predicates: [], nouns: [] }

/** Fail-soft counters, so a silent outage is assertable rather than inferred. */
const depHealth = { attempts: 0, failures: 0, consecutiveFailures: 0 }
const DEP_ALERT_AFTER = 20

export function depHealthSnapshot(): Readonly<typeof depHealth> {
    return { ...depHealth }
}

export function resetDepHealth(): void {
    depHealth.attempts = 0
    depHealth.failures = 0
    depHealth.consecutiveFailures = 0
}

/**
 * Parse one text into index-ready dependency keys.
 *
 * `speaker` matters more than it looks: memory subjects are 77.5% pronouns
 * while question subjects are 9.1%, so without resolving first person to the
 * turn's speaker the subject side of every key fails to match. Supplying it
 * took subject+verb match rate from 7.8% to 44.3%.
 */
export async function parseDepKeys(
    text: string,
    log: FastifyBaseLogger,
    speaker?: string,
): Promise<DepKeys | null> {
    const url = DEP_URL()
    if (url == null || text.trim().length === 0) return null
    const base = url.replace(/\/+$/, '')
    depHealth.attempts++
    try {
        const resp = await axios.post(
            `${base}/parse`,
            { text, speaker: speaker ?? null },
            {
                timeout: depTimeoutMs(),
                headers: { 'content-type': 'application/json' },
                httpAgent: depHttpAgent,
                httpsAgent: depHttpsAgent,
            },
        )
        const d = resp.data as Partial<DepKeys>
        depHealth.consecutiveFailures = 0
        return {
            sp: Array.isArray(d.sp) ? d.sp : [],
            po: Array.isArray(d.po) ? d.po : [],
            predicates: Array.isArray(d.predicates) ? d.predicates : [],
            nouns: Array.isArray(d.nouns) ? d.nouns : [],
        }
    }
    catch (err) {
        depHealth.failures++
        depHealth.consecutiveFailures++
        log.warn({ err, url: base }, 'dep-parse failed — KG boost skipped, serving hybrid ordering')
        const n = depHealth.consecutiveFailures
        if (n === DEP_ALERT_AFTER || (n > DEP_ALERT_AFTER && n % 100 === 0)) {
            log.error({
                consecutiveFailures: n,
                attempts: depHealth.attempts,
                failures: depHealth.failures,
                timeoutMs: depTimeoutMs(),
                url: base,
            }, 'dep-parse has failed continuously — the KG boost is inert, treat ' +
               'accuracy measurements taken now as boost-OFF')
        }
        return null
    }
}

/**
 * Batch parse for the write path and backfill. One HTTP round trip per memory
 * would make a corpus backfill bound by network rather than by parsing, and the
 * sidecar's `nlp.pipe` is materially faster than a loop on its side too.
 *
 * Returns `null` on failure (caller stores nothing and the row simply has no
 * dependency keys — the columns are nullable precisely so this degrades).
 */
export async function parseDepKeysBatch(
    texts: string[],
    log: FastifyBaseLogger,
    speakers?: Array<string | undefined>,
): Promise<DepKeys[] | null> {
    const url = DEP_URL()
    if (url == null || texts.length === 0) return null
    const base = url.replace(/\/+$/, '')
    depHealth.attempts++
    try {
        const resp = await axios.post(
            `${base}/parse_batch`,
            { texts, speakers: speakers?.map((s) => s ?? null) ?? null },
            {
                // Scaled by batch size: a fixed timeout that is right for one
                // memory is wrong for two hundred, and the reranker regression
                // came from exactly that mismatch.
                timeout: depTimeoutMs() + texts.length * 20,
                headers: { 'content-type': 'application/json' },
                httpAgent: depHttpAgent,
                httpsAgent: depHttpsAgent,
            },
        )
        const results = (resp.data as { results?: Array<Partial<DepKeys>> }).results
        if (!Array.isArray(results) || results.length !== texts.length) {
            // Length mismatch means the results cannot be aligned to inputs, and
            // writing misaligned keys would corrupt the index silently. Refuse.
            throw new Error(`dep-parse returned ${results?.length ?? 0} of ${texts.length}`)
        }
        depHealth.consecutiveFailures = 0
        return results.map((d) => ({
            sp: Array.isArray(d.sp) ? d.sp : [],
            po: Array.isArray(d.po) ? d.po : [],
            predicates: Array.isArray(d.predicates) ? d.predicates : [],
            nouns: Array.isArray(d.nouns) ? d.nouns : [],
        }))
    }
    catch (err) {
        depHealth.failures++
        depHealth.consecutiveFailures++
        log.warn({ err, count: texts.length, url: base }, 'dep-parse batch failed')
        return null
    }
}

export { EMPTY as EMPTY_DEP_KEYS }

/**
 * Minimum IDF a key needs before it may RETRIEVE.
 *
 * Selectivity is the whole mechanism, not a tuning knob. A key present on 500
 * memories fetches 500 memories, which is how every earlier naive KG-filter
 * attempt failed. At the 2.0 default (df <= ~13% of a 5,900-memory corpus),
 * simulation over 1,969 questions added +17.2 candidates per query and put gold
 * into 158 questions that the dense pool missed entirely.
 */
export function kgFetchMinIdf(): number {
    const raw = Number(process.env.AP_MEMORY_KG_FETCH_MIN_IDF ?? 2.0)
    return Number.isFinite(raw) && raw > 0 ? raw : 2.0
}

/**
 * How many KG-fetched candidates to admit per query.
 *
 * Measured cost/benefit (simulation, 1,969 questions): 10 -> +4.7 candidates and
 * 113 questions gain gold; 30 -> +17.2 and 158; 100 -> +68.3 and 201. 30 is the
 * knee — beyond it the reranker pays linearly for a thinning return.
 */
export function kgFetchTopN(): number {
    const raw = Number(process.env.AP_MEMORY_KG_FETCH_TOP_N ?? 30)
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 30
}
