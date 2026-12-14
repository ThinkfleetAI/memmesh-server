/**
 * Cross-encoder reranker client for the SaaS hybrid search path (issue #191).
 *
 * The Rust engine (memory-retrieve) already rescores its candidate pool with a
 * self-hosted `bge-reranker-v2-m3` behind a HuggingFace TEI `/rerank` endpoint
 * (`crates/embed/src/rerank.rs`). The SaaS *hybrid* retriever
 * (`agentMemoryService.search`) — what the brain MCP `memory_search`, the
 * router, and `/admin/memory/search` actually hit — never reached that stage.
 * This client lets the hybrid path reuse the SAME service and request/response
 * contract so consumption-path precision matches the gRPC keyword path.
 *
 * Contract (identical to the engine's RemoteReranker):
 *   POST {MEMORY_RERANK_URL}/rerank  {"query": string, "texts": string[]}
 *   -> [{"index": number, "score": number}]   (unordered; map back via index)
 *
 * Everything here is best-effort / fail-soft: any misconfiguration, timeout, or
 * HTTP error resolves to `null` so the caller keeps the un-reranked hybrid
 * order. A reranker outage must degrade to today's behavior, never error.
 */

import axios from 'axios'
import { FastifyBaseLogger } from 'fastify'
import http from 'http'
import https from 'https'

/**
 * Keep-alive agents, so rerank batches reuse ONE connection instead of opening
 * a fresh TCP connection per request.
 *
 * Measured before this existed: reranking 300 candidates took ~4,123ms end to
 * end, while the reranker service itself does 300 docs in ~923ms (~325 docs/s,
 * measured directly against the pod). The missing ~3,200ms was spread over 10
 * sequential requests — ~320ms each, for a service inside the same cluster.
 * That is the shape of connection setup, not inference: Node's default agent
 * does not reuse sockets, so every batch paid a TCP handshake and slow start.
 *
 * `maxSockets` bounds how many connections can exist at once, which matters
 * because the batches below now run concurrently.
 */
const KEEP_ALIVE_MS = 30_000
const rerankHttpAgent = new http.Agent({ keepAlive: true, keepAliveMsecs: KEEP_ALIVE_MS, maxSockets: 16 })
const rerankHttpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: KEEP_ALIVE_MS, maxSockets: 16 })

/**
 * How many rerank batches may be in flight at once
 * (`MEMORY_RERANK_BATCH_CONCURRENCY`, default 4).
 *
 * Batching used to be strictly sequential — `await` inside a `for` loop — with
 * the stated reason that "one slow batch can't fan out unbounded concurrent
 * load onto the reranker". That concern is real and is preserved: this is
 * BOUNDED concurrency, not `Promise.all` over every batch. The engine learned
 * the same lesson the hard way, where firing all batches at once put ~224
 * documents on the GPU simultaneously and returned HTTP 424
 * CUDA_ERROR_OUT_OF_MEMORY — which rerank swallows as "keep hybrid ordering",
 * silently dropping the precision stage on a third of queries.
 *
 * 4 is what the engine now runs against the same dedicated T4 with zero 424s
 * over a full benchmark sweep.
 */
function rerankBatchConcurrency(): number {
    const raw = Number(process.env.MEMORY_RERANK_BATCH_CONCURRENCY ?? 4)
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 4
}

/** Reuse the engine's env name so a single URL can serve both paths. */
const RERANK_URL = (): string | undefined => process.env.MEMORY_RERANK_URL?.trim() || undefined

/** Model id sent for logging/parity with the engine; TEI ignores it for scoring. */
const RERANK_MODEL = (): string => process.env.MEMORY_RERANK_MODEL?.trim() || 'bge-reranker-v2-m3'

/**
 * Master switch. Reranking runs on the hybrid path ONLY when the global flag is
 * on AND a URL is configured. Where no reranker is deployed (URL unset) this is
 * always false, so behavior is unchanged — the safe default the issue asks for.
 */
export function isRerankConfigured(): boolean {
    return process.env.AP_MEMORY_RERANK_ENABLED === 'true' && RERANK_URL() != null
}

/**
 * Largest candidate pool sent to the cross-encoder in one search. Bounds
 * latency: the cross-encoder is the slow stage (it was the gRPC path's
 * slowness), so we cap how many (query, doc) pairs it ever scores. Default 64
 * — plenty above a typical `limit`, small enough to stay fast.
 */
export function rerankTopN(): number {
    const raw = Number(process.env.MEMORY_RERANK_TOP_N ?? process.env.AP_MEMORY_RERANK_TOP_N ?? 64)
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 64
}

/**
 * How hard the cross-encoder score overrides the hybrid (vector+BM25) score,
 * 0..1. 1 = rerank fully replaces the hybrid similarity; 0 = ignore the
 * reranker. Default 0.7 — lean on the cross-encoder (it distinguishes the exact
 * fact from a lexically-similar sibling far better than BM25) while keeping a
 * little hybrid signal so recency/importance can still tie-break downstream.
 */
export function rerankBlend(): number {
    const raw = Number(process.env.AP_MEMORY_RERANK_BLEND ?? 0.7)
    return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.7
}

/**
 * Per-request timeout (ms). Keeps one slow/hung reranker call from blocking a
 * search.
 *
 * This must be read against how long a batch ACTUALLY takes under load, not
 * uncontended. The reranker does ~325 docs/s with the GPU to itself but ~24
 * docs/s when several searches are in flight — a 13x spread. A 32-doc batch is
 * therefore ~100ms idle and ~1,300ms busy, and a whole 120-doc pool ~5,000ms.
 *
 * A previous 4,000ms setting sat inside that spread: fine on a quiet system,
 * and on a busy one 1,869 rerank calls timed out in a single benchmark run.
 * Because this client is fail-soft, every one of those degraded to hybrid
 * ordering without erroring, and the run scored 66.3% — indistinguishable from
 * rerank being switched off — while reporting success. The default is now above
 * the loaded-batch time so that a timeout means "hung", not "busy".
 */
function rerankTimeoutMs(): number {
    const raw = Number(process.env.AP_MEMORY_RERANK_TIMEOUT_MS ?? 10_000)
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 10_000
}

/**
 * Fail-soft hides outages, so count them.
 *
 * Degrading to hybrid ordering is the right behaviour for one bad request and
 * the wrong thing to be quiet about for thousands: the search still returns
 * results, the caller cannot tell the precision stage was skipped, and a scored
 * run silently measures a system that was never running. These counters make
 * "rerank was inert" assertable after the fact instead of inferable from an
 * accuracy drop.
 */
const rerankHealth = { attempts: 0, failures: 0, consecutiveFailures: 0 }

/** Attempts/failures since process start (or since `resetRerankHealth`). */
export function rerankHealthSnapshot(): Readonly<typeof rerankHealth> {
    return { ...rerankHealth }
}

/** Zero the counters — call before a scored run so the numbers cover only it. */
export function resetRerankHealth(): void {
    rerankHealth.attempts = 0
    rerankHealth.failures = 0
    rerankHealth.consecutiveFailures = 0
}

/**
 * Escalate once a run of failures proves this is systemic rather than a blip.
 * Logged at ERROR (the individual failure stays WARN) and only on crossing the
 * threshold and every 100th failure after, so an outage is loud without a
 * saturated reranker filling the log with one line per query.
 */
const RERANK_ALERT_AFTER = 20

// Payload bounds — same rationale as the engine's RemoteReranker. A single
// request carrying the whole pool of long documents overflows the TEI payload
// limit (HTTP 413), which would silently drop reranking on exactly the
// long-document queries it matters most for. Batch by count AND bytes, and
// clamp each doc (bge-* truncates ~512 tokens anyway, so the tail can't change
// the score — clamping is free accuracy-wise and keeps one huge doc from
// 413-ing a batch on its own).
const RERANK_BATCH = 32
const RERANK_MAX_BATCH_CHARS = 24_000
const RERANK_MAX_DOC_CHARS = 2_000

/** Clamp a doc to RERANK_MAX_DOC_CHARS, never slicing mid-surrogate. */
function clampDoc(d: string): string {
    if (d.length <= RERANK_MAX_DOC_CHARS) return d
    // slice by code points to avoid splitting a surrogate pair
    return Array.from(d).slice(0, RERANK_MAX_DOC_CHARS).join('')
}

/** Contiguous batches bounded by BOTH count and total chars. */
function batchRanges(docs: string[]): Array<[number, number]> {
    const out: Array<[number, number]> = []
    let start = 0
    let chars = 0
    for (let i = 0; i < docs.length; i++) {
        const overCount = i - start >= RERANK_BATCH
        const overChars = i > start && chars + docs[i].length > RERANK_MAX_BATCH_CHARS
        if (overCount || overChars) {
            out.push([start, i])
            start = i
            chars = 0
        }
        chars += docs[i].length
    }
    if (start < docs.length) out.push([start, docs.length])
    return out
}

type RankResult = { index: number, score: number }

async function rerankBatch(base: string, query: string, texts: string[]): Promise<number[]> {
    const resp = await axios.post(
        `${base}/rerank`,
        { query, texts },
        {
            timeout: rerankTimeoutMs(),
            headers: { 'content-type': 'application/json' },
            httpAgent: rerankHttpAgent,
            httpsAgent: rerankHttpsAgent,
        },
    )
    const results = resp.data as RankResult[]
    // TEI returns results unordered; map back to input order via `index`.
    const scores = new Array<number>(texts.length).fill(Number.NEGATIVE_INFINITY)
    if (Array.isArray(results)) {
        for (const r of results) {
            if (r != null && typeof r.index === 'number' && r.index >= 0 && r.index < scores.length) {
                scores[r.index] = typeof r.score === 'number' ? r.score : Number.NEGATIVE_INFINITY
            }
        }
    }
    return scores
}

/**
 * Score each (query, doc) pair with the cross-encoder. Returns raw scores
 * aligned to the input order, or `null` on any failure (unconfigured, timeout,
 * HTTP error, malformed response) so the caller keeps the hybrid ordering.
 * Never throws.
 */
export async function rerankDocuments(
    query: string,
    docs: string[],
    log: FastifyBaseLogger,
): Promise<number[] | null> {
    const url = RERANK_URL()
    if (url == null || docs.length === 0) return null
    const base = url.replace(/\/+$/, '')
    rerankHealth.attempts++
    try {
        const capped = docs.map(clampDoc)
        const ranges = batchRanges(capped)

        // Run batches with BOUNDED concurrency instead of one at a time.
        //
        // Sequential batching cost ~4.1s for a 300-candidate rerank that the
        // service itself completes in ~0.9s. The batches are independent — the
        // cross-encoder scores each (query, doc) pair on its own, with no
        // cross-batch normalisation — so awaiting them in turn serialises work
        // that has no ordering requirement.
        //
        // Bounded, not `Promise.all`: the original comment warned that one slow
        // batch must not fan out unbounded load onto the reranker, and that
        // warning is correct. Unbounded concurrency is what put ~224 documents
        // on the engine's GPU at once and returned 424 CUDA_ERROR_OUT_OF_MEMORY
        // — which this client swallows as "keep hybrid ordering", so the
        // precision stage disappears silently rather than failing.
        //
        // Results are written back BY INDEX, so completion order cannot disturb
        // the input alignment the caller depends on.
        const perBatch: number[][] = new Array(ranges.length)
        const limit = rerankBatchConcurrency()
        let next = 0
        const workers = Array.from({ length: Math.min(limit, ranges.length) }, async () => {
            for (;;) {
                const i = next++
                if (i >= ranges.length) return
                const [s, e] = ranges[i]
                perBatch[i] = await rerankBatch(base, query, capped.slice(s, e))
            }
        })
        await Promise.all(workers)
        rerankHealth.consecutiveFailures = 0
        return perBatch.flat()
    }
    catch (err) {
        // LOUD but non-fatal: the precision stage didn't run and the search
        // degrades to hybrid ordering. WARN (not ERROR) — the fallback is
        // correct, just less precise — but carries enough to tell a payload
        // (413) problem from a down/misconfigured reranker.
        rerankHealth.failures++
        rerankHealth.consecutiveFailures++
        log.warn({ err, model: RERANK_MODEL(), candidates: docs.length, url: base },
            'rerank failed — precision stage skipped, serving hybrid ordering')

        // A sustained run means the reranker is effectively off. Say so at ERROR,
        // because the symptom otherwise only shows up as an unexplained accuracy
        // drop long after the fact.
        const n = rerankHealth.consecutiveFailures
        if (n === RERANK_ALERT_AFTER || (n > RERANK_ALERT_AFTER && n % 100 === 0)) {
            log.error({
                consecutiveFailures: n,
                attempts: rerankHealth.attempts,
                failures: rerankHealth.failures,
                timeoutMs: rerankTimeoutMs(),
                batchConcurrency: rerankBatchConcurrency(),
                model: RERANK_MODEL(),
                url: base,
            }, 'rerank has failed continuously — search is serving hybrid ordering, ' +
               'treat accuracy measurements taken now as rerank-OFF')
        }
        return null
    }
}
