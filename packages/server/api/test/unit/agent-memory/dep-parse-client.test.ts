/* eslint-disable import-x/order -- `vi.mock` is hoisted above the imports, so
   axios must be imported AFTER the mock declaration for the mock to apply.
   Sorting it first would silently give every test the real axios. The sibling
   reranker-client test carries the same ordering for the same reason. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// axios is mocked so the fail-soft and alignment behaviour can be tested
// without a running spaCy sidecar.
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
    return import('../../../src/app/chatbot/agent-memory/dep-parse-client')
}

beforeEach(() => {
    vi.resetModules()
    post.mockReset()
    ;(log as unknown as { warn: ReturnType<typeof vi.fn> }).warn.mockClear()
    ;(log as unknown as { error: ReturnType<typeof vi.fn> }).error.mockClear()
    process.env.MEMORY_DEP_PARSE_URL = 'http://spacy.test'
    process.env.AP_MEMORY_DEP_BOOST_ENABLED = 'true'
    delete process.env.AP_MEMORY_DEP_BOOST_WEIGHT
})

afterEach(() => {
    delete process.env.MEMORY_DEP_PARSE_URL
    delete process.env.AP_MEMORY_DEP_BOOST_ENABLED
    delete process.env.AP_MEMORY_DEP_BOOST_WEIGHT
})

describe('dep-parse configuration', () => {
    it('is inert unless BOTH the flag and a URL are set', async () => {
        // The boost changes ranking, so it must never switch itself on from a
        // half-configured environment.
        delete process.env.MEMORY_DEP_PARSE_URL
        let mod = await load()
        expect(mod.isDepParseConfigured()).toBe(false)

        vi.resetModules()
        process.env.MEMORY_DEP_PARSE_URL = 'http://spacy.test'
        process.env.AP_MEMORY_DEP_BOOST_ENABLED = 'false'
        mod = await load()
        expect(mod.isDepParseConfigured()).toBe(false)

        vi.resetModules()
        process.env.AP_MEMORY_DEP_BOOST_ENABLED = 'true'
        mod = await load()
        expect(mod.isDepParseConfigured()).toBe(true)
    })

    it('defaults the boost weight to the measured optimum', async () => {
        // 0.10 is not arbitrary: swept at 0.02/0.05/0.10/0.20 over 1,973
        // questions, all@1 peaked at 0.10 (32.0%) and fell back by 0.20 (30.9%).
        const { depBoostWeight } = await load()
        expect(depBoostWeight()).toBeCloseTo(0.10)
    })

    it('rejects a negative weight rather than inverting the ranking', async () => {
        process.env.AP_MEMORY_DEP_BOOST_WEIGHT = '-1'
        const { depBoostWeight } = await load()
        expect(depBoostWeight()).toBeCloseTo(0.10)
    })
})

describe('parseDepKeys', () => {
    it('returns the four key classes', async () => {
        post.mockResolvedValue({
            data: {
                sp: ['joanna|write'], po: ['give|joanna'],
                predicates: ['write', 'give'], nouns: ['dog', 'tilly'],
            },
        })
        const { parseDepKeys } = await load()
        const keys = await parseDepKeys('What does Joanna do while she writes?', log)
        expect(keys).toEqual({
            sp: ['joanna|write'], po: ['give|joanna'],
            predicates: ['write', 'give'], nouns: ['dog', 'tilly'],
        })
    })

    it('passes the speaker through, which the subject side depends on', async () => {
        // Memory subjects are 77.5% pronouns against 9.1% in questions, so
        // without first-person resolution no subject key can ever match.
        post.mockResolvedValue({ data: { sp: [], po: [], predicates: [], nouns: [] } })
        const { parseDepKeys } = await load()
        await parseDepKeys('I still have that dog', log, 'Joanna')
        expect(post.mock.calls[0][1]).toMatchObject({ speaker: 'Joanna' })
    })

    it('returns null on failure so search keeps its hybrid ordering', async () => {
        post.mockRejectedValue(new Error('sidecar down'))
        const { parseDepKeys } = await load()
        expect(await parseDepKeys('anything', log)).toBeNull()
    })

    it('tolerates a malformed response without throwing', async () => {
        // A partial or garbage payload must degrade to empty keys, not crash a
        // search — the boost is an enhancement, never a dependency.
        post.mockResolvedValue({ data: { sp: 'not-an-array', predicates: null } })
        const { parseDepKeys } = await load()
        expect(await parseDepKeys('q', log)).toEqual({
            sp: [], po: [], predicates: [], nouns: [],
        })
    })

    it('does not call out for empty text', async () => {
        const { parseDepKeys } = await load()
        expect(await parseDepKeys('   ', log)).toBeNull()
        expect(post).not.toHaveBeenCalled()
    })
})

describe('parseDepKeysBatch', () => {
    it('refuses a length mismatch rather than writing misaligned keys', async () => {
        // Silently misaligned keys would attribute one memory's structure to
        // another and corrupt the index in a way no test downstream would catch.
        post.mockResolvedValue({ data: { results: [{ sp: [], po: [], predicates: [], nouns: [] }] } })
        const { parseDepKeysBatch } = await load()
        expect(await parseDepKeysBatch(['a', 'b', 'c'], log)).toBeNull()
    })

    it('keeps results aligned to inputs', async () => {
        post.mockResolvedValue({
            data: {
                results: [
                    { sp: ['a|x'], po: [], predicates: ['x'], nouns: [] },
                    { sp: ['b|y'], po: [], predicates: ['y'], nouns: [] },
                ],
            },
        })
        const { parseDepKeysBatch } = await load()
        const out = await parseDepKeysBatch(['first', 'second'], log)
        expect(out?.[0].sp).toEqual(['a|x'])
        expect(out?.[1].sp).toEqual(['b|y'])
    })

    it('scales the timeout with batch size', async () => {
        // A fixed timeout right for one memory is wrong for two hundred — the
        // rerank regression came from exactly that mismatch.
        post.mockResolvedValue({ data: { results: Array.from({ length: 100 }, () => ({})) } })
        const { parseDepKeysBatch } = await load()
        await parseDepKeysBatch(Array.from({ length: 100 }, () => 'x'), log)
        expect(post.mock.calls[0][2].timeout).toBeGreaterThan(2_000)
    })
})

describe('dep-parse health accounting', () => {
    it('escalates to ERROR only once failures are sustained', async () => {
        // Same lesson as the reranker: fail-soft made a real outage invisible
        // for 1,869 calls, and the run reported success at a score
        // indistinguishable from the feature being off.
        const { parseDepKeys, resetDepHealth, depHealthSnapshot } = await load()
        resetDepHealth()
        const error = log.error as unknown as ReturnType<typeof vi.fn>

        post.mockRejectedValue(new Error('down'))
        await parseDepKeys('q', log)
        expect(error).not.toHaveBeenCalled()

        for (let i = 0; i < 19; i++) await parseDepKeys('q', log)
        expect(error).toHaveBeenCalledTimes(1)
        expect(depHealthSnapshot()).toMatchObject({ failures: 20, consecutiveFailures: 20 })
    })

    it('clears the streak on recovery', async () => {
        const { parseDepKeys, resetDepHealth, depHealthSnapshot } = await load()
        resetDepHealth()
        post.mockRejectedValue(new Error('down'))
        for (let i = 0; i < 5; i++) await parseDepKeys('q', log)
        expect(depHealthSnapshot().consecutiveFailures).toBe(5)

        post.mockResolvedValue({ data: { sp: [], po: [], predicates: [], nouns: [] } })
        await parseDepKeys('q', log)
        expect(depHealthSnapshot().consecutiveFailures).toBe(0)
    })
})
