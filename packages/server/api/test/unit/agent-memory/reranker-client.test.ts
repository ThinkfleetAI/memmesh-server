import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// axios is mocked so the batching/ordering logic can be tested without a
// reranker service. Each mocked call echoes back scores derived from the text
// it was given, which is what makes misalignment detectable.
vi.mock('axios', () => ({
    default: { post: vi.fn() },
}))

import axios from 'axios'

const post = axios.post as unknown as ReturnType<typeof vi.fn>

const log = {
    warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn(),
} as never

async function load() {
    // imported lazily so env changes are picked up per test
    return import('../../../src/app/chatbot/agent-memory/reranker-client')
}

beforeEach(() => {
    vi.resetModules()
    post.mockReset()
    process.env.MEMORY_RERANK_URL = 'http://rerank.test'
    process.env.AP_MEMORY_RERANK_ENABLED = 'true'
    delete process.env.MEMORY_RERANK_BATCH_CONCURRENCY
})

afterEach(() => {
    delete process.env.MEMORY_RERANK_URL
    delete process.env.AP_MEMORY_RERANK_ENABLED
    delete process.env.MEMORY_RERANK_BATCH_CONCURRENCY
})

describe('rerankDocuments batching', () => {
    it('keeps scores aligned to input order when batches finish OUT of order', async () => {
        // The failure this guards against is silent and severe: batches now run
        // concurrently, so if results were appended in COMPLETION order the
        // scores would attach to the wrong documents and every search would be
        // mis-ranked with no error anywhere.
        //
        // Each doc carries its own index as text; the fake service returns that
        // index as the score. Correct alignment therefore means scores[i] === i.
        // Later batches are made to resolve FIRST.
        let call = 0
        post.mockImplementation(async (_url: string, body: { texts: string[] }) => {
            const mine = call++
            // batch 0 resolves last, so completion order is reversed
            await new Promise((r) => setTimeout(r, mine === 0 ? 30 : 1))
            return {
                data: body.texts.map((t, i) => ({ index: i, score: Number(t) })),
            }
        })

        const { rerankDocuments } = await load()
        const docs = Array.from({ length: 100 }, (_, i) => String(i))
        const scores = await rerankDocuments('q', docs, log)

        expect(scores).not.toBeNull()
        expect(scores).toHaveLength(100)
        // scores[i] must equal i — anything else is a misalignment
        expect(scores).toEqual(docs.map(Number))
        expect(post.mock.calls.length).toBeGreaterThan(1)  // it really did batch
    })

    it('never exceeds the configured concurrency', async () => {
        // Bounded, not Promise.all. Unbounded fan-out is what put ~224 documents
        // on the engine's GPU at once and returned 424 CUDA_ERROR_OUT_OF_MEMORY,
        // which this client swallows as "keep hybrid ordering" — the precision
        // stage vanishing without an error.
        process.env.MEMORY_RERANK_BATCH_CONCURRENCY = '3'
        let inFlight = 0
        let peak = 0
        post.mockImplementation(async (_url: string, body: { texts: string[] }) => {
            inFlight++
            peak = Math.max(peak, inFlight)
            await new Promise((r) => setTimeout(r, 5))
            inFlight--
            return { data: body.texts.map((_t, i) => ({ index: i, score: 1 })) }
        })

        const { rerankDocuments } = await load()
        await rerankDocuments('q', Array.from({ length: 200 }, (_, i) => `d${i}`), log)

        expect(post.mock.calls.length).toBeGreaterThan(3)
        expect(peak).toBeLessThanOrEqual(3)
    })

    it('returns null on failure so the caller keeps the hybrid ordering', async () => {
        // Fail-soft is the contract: a reranker outage must degrade to today's
        // behaviour, never error. Concurrency must not change that.
        post.mockRejectedValue(new Error('reranker down'))
        const { rerankDocuments } = await load()
        const scores = await rerankDocuments('q', ['a', 'b', 'c'], log)
        expect(scores).toBeNull()
    })

    it('does nothing when there are no documents', async () => {
        const { rerankDocuments } = await load()
        expect(await rerankDocuments('q', [], log)).toBeNull()
        expect(post).not.toHaveBeenCalled()
    })
})

describe('rerank health accounting', () => {
    // Fail-soft made a real outage invisible: 1,869 rerank calls timed out
    // during a scored benchmark run, every one degraded to hybrid ordering
    // without erroring, and the run reported success at 66.3% — the same score
    // as rerank switched off. These tests exist so that failure is countable
    // and, once sustained, loud.

    it('counts attempts and failures so a degraded run is assertable', async () => {
        const { rerankDocuments, rerankHealthSnapshot, resetRerankHealth } = await load()
        resetRerankHealth()

        post.mockResolvedValue({ data: [{ index: 0, score: 1 }] })
        await rerankDocuments('q', ['a'], log)
        post.mockRejectedValue(new Error('timeout of 4000ms exceeded'))
        await rerankDocuments('q', ['b'], log)

        expect(rerankHealthSnapshot()).toMatchObject({ attempts: 2, failures: 1 })
    })

    it('escalates to ERROR once failures are sustained, not on the first one', async () => {
        const { rerankDocuments, resetRerankHealth } = await load()
        resetRerankHealth()
        const error = log.error as unknown as ReturnType<typeof vi.fn>
        error.mockClear()

        post.mockRejectedValue(new Error('timeout of 4000ms exceeded'))
        // A single blip is expected background noise and must stay at WARN.
        await rerankDocuments('q', ['a'], log)
        expect(error).not.toHaveBeenCalled()

        for (let i = 0; i < 19; i++) await rerankDocuments('q', ['a'], log)
        expect(error).toHaveBeenCalledTimes(1)
        expect(error.mock.calls[0][0]).toMatchObject({ consecutiveFailures: 20 })
    })

    it('clears the failure streak once reranking recovers', async () => {
        // Otherwise a system that fails 19 times an hour would eventually alert
        // on an outage that never happened.
        const { rerankDocuments, rerankHealthSnapshot, resetRerankHealth } = await load()
        resetRerankHealth()

        post.mockRejectedValue(new Error('down'))
        for (let i = 0; i < 5; i++) await rerankDocuments('q', ['a'], log)
        expect(rerankHealthSnapshot().consecutiveFailures).toBe(5)

        post.mockResolvedValue({ data: [{ index: 0, score: 1 }] })
        await rerankDocuments('q', ['a'], log)
        expect(rerankHealthSnapshot().consecutiveFailures).toBe(0)
    })

    it('defaults the timeout above a loaded batch, not inside the load spread', async () => {
        // The reranker does ~325 docs/s idle and ~24 docs/s under load. The old
        // 1,500ms default sat inside that spread, so timeouts meant "busy"
        // rather than "hung" and rerank vanished exactly when traffic arrived.
        delete process.env.AP_MEMORY_RERANK_TIMEOUT_MS
        const { rerankDocuments } = await load()
        post.mockResolvedValue({ data: [{ index: 0, score: 1 }] })
        await rerankDocuments('q', ['a'], log)
        expect(post.mock.calls[0][2].timeout).toBeGreaterThanOrEqual(10_000)
    })
})
