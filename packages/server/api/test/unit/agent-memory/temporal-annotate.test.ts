import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
    annotateRelativeDates,
    relativePhrasesIn,
} from '../../../src/app/chatbot/agent-memory/temporal-annotate'

const log = { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() } as never

describe('relativePhrasesIn — deliberately narrow', () => {
    it('finds the phrases whose meaning depends on when they were said', () => {
        expect(relativePhrasesIn("I've been playing for a month now")).toEqual(['a month now'])
        expect(relativePhrasesIn('Last week I scored 40 points')).toEqual(['Last week'])
        expect(relativePhrasesIn('two years ago we moved')).toEqual(['two years ago'])
    })

    // An absolute date needs no help, and annotating it would add noise to
    // memories that were already answerable.
    it('ignores text that already states an absolute date', () => {
        expect(relativePhrasesIn('I moved in March 2022')).toEqual([])
        expect(relativePhrasesIn('On 27 March we met')).toEqual([])
    })

    // Measured: "lately" (69) and "recently" (50) dominate what Duckling
    // refuses, and refusing them is CORRECT — they have no determinate value.
    // Writing a date for them would be inventing precision.
    it('does not treat vague phrases as resolvable', () => {
        expect(relativePhrasesIn('Things have been hectic lately')).toEqual([])
        expect(relativePhrasesIn('I saw him recently')).toEqual([])
        expect(relativePhrasesIn('the other day I baked')).toEqual([])
    })

    it('deduplicates case-insensitively', () => {
        expect(relativePhrasesIn('Last week and last week again')).toEqual(['Last week'])
    })
})

describe('annotateRelativeDates', () => {
    const OLD = process.env.AP_MEMORY_ANNOTATE_DATES
    const OLD_URL = process.env.MEMORY_DUCKLING_URL

    beforeEach(() => {
        process.env.AP_MEMORY_ANNOTATE_DATES = 'true'
        process.env.MEMORY_DUCKLING_URL = 'http://duckling.test'
    })
    afterEach(() => {
        process.env.AP_MEMORY_ANNOTATE_DATES = OLD
        process.env.MEMORY_DUCKLING_URL = OLD_URL
        vi.unstubAllGlobals()
    })

    function duckling(payload: unknown) {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async () => payload,
        })))
    }

    it('appends the resolved date without altering the original sentence', async () => {
        // "a month now" against a memory dated 2022-03-27 -> February 2022,
        // which is the gold answer to a question we currently get wrong.
        duckling([{ body: 'a month now', value: { type: 'value', value: '2022-02-27T00:00:00.000Z', grain: 'month' } }])
        const src = "John: I've been playing for a month now, it's been tough but fun."
        const out = await annotateRelativeDates(src, new Date('2022-03-27T00:00:00Z'), log)
        expect(out.startsWith(src)).toBe(true)
        expect(out).toContain('February 2022')
    })

    it('renders at the grain Duckling resolved to, inventing no precision', async () => {
        duckling([{ body: 'last month', value: { type: 'value', value: '2023-07-01T00:00:00.000Z', grain: 'month' } }])
        const out = await annotateRelativeDates('I bought it last month', new Date('2023-08-19T00:00:00Z'), log)
        expect(out).toContain('July 2023')
        expect(out).not.toContain('July 1, 2023')
    })

    // Uses a DUCKLING-only phrase on purpose. "a month now" is no longer a
    // valid subject for this test: it is a duration-to-present idiom that our
    // own logic resolves without Duckling, precisely because Duckling gets it
    // wrong.
    it('writes nothing when Duckling resolves nothing', async () => {
        duckling([])
        const src = 'Last week I scored 40 points'
        expect(await annotateRelativeDates(src, new Date('2023-07-16T00:00:00Z'), log)).toBe(src)
    })

    it('is off unless explicitly enabled', async () => {
        process.env.AP_MEMORY_ANNOTATE_DATES = 'false'
        duckling([{ body: 'last week', value: { type: 'value', value: '2023-07-09T00:00:00.000Z', grain: 'day' } }])
        const src = 'Last week I scored 40 points'
        expect(await annotateRelativeDates(src, new Date('2023-07-16T00:00:00Z'), log)).toBe(src)
    })

    // Without a reference date Duckling anchors to the server clock, which for
    // a 2022 conversation is years wrong — and wrong in a way that looks
    // successful. Refuse rather than guess.
    it('refuses without a reference date', async () => {
        duckling([{ body: 'last week', value: { type: 'value', value: '2026-08-01T00:00:00.000Z', grain: 'day' } }])
        const src = 'Last week I scored 40 points'
        expect(await annotateRelativeDates(src, null, log)).toBe(src)
        expect(await annotateRelativeDates(src, new Date('nonsense'), log)).toBe(src)
    })

    // The backfill must be safe to run twice.
    it('is idempotent', async () => {
        duckling([{ body: 'last week', value: { type: 'value', value: '2023-07-09T00:00:00.000Z', grain: 'day' } }])
        const once = await annotateRelativeDates('Last week I scored 40', new Date('2023-07-16T00:00:00Z'), log)
        const twice = await annotateRelativeDates(once, new Date('2023-07-16T00:00:00Z'), log)
        expect(twice).toBe(once)
    })

    it('fails soft when Duckling is unreachable', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED') }))
        const src = 'Last week I scored 40 points'
        expect(await annotateRelativeDates(src, new Date('2023-07-16T00:00:00Z'), log)).toBe(src)
    })

    it('leaves text with no relative phrase untouched', async () => {
        duckling([])
        const src = 'John: I play drums. Here is a pic of my set.'
        expect(await annotateRelativeDates(src, new Date('2022-03-27T00:00:00Z'), log)).toBe(src)
    })
})

describe('duration-to-present idioms — resolved by OUR logic, not Duckling', () => {
    const OLD = process.env.AP_MEMORY_ANNOTATE_DATES
    const OLD_URL = process.env.MEMORY_DUCKLING_URL

    beforeEach(() => {
        process.env.AP_MEMORY_ANNOTATE_DATES = 'true'
        process.env.MEMORY_DUCKLING_URL = 'http://duckling.test'
    })
    afterEach(() => {
        process.env.AP_MEMORY_ANNOTATE_DATES = OLD
        process.env.MEMORY_DUCKLING_URL = OLD_URL
        vi.unstubAllGlobals()
    })

    // THE REGRESSION. Asked to parse "a month now", Duckling matches the bare
    // word "now" and returns the reference date — which looks like a successful
    // resolution and is the reference date restated. That produced
    // "[dates: a month now = March 27, 2022]" on the exact memory this feature
    // was built for, where the answer is February 2022.
    it('resolves "a month now" BACKWARD from the memory date, not to it', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            // what Duckling really returns for this input
            json: async () => [{ body: 'now', value: { type: 'value', value: '2022-03-26T00:00:00.000Z', grain: 'second' } }],
        })))
        const out = await annotateRelativeDates(
            "John: I've been playing for a month now, it's been tough but fun.",
            new Date('2022-03-27T00:00:00Z'), log)
        expect(out).toContain('February 2022')
        expect(out).not.toContain('March 27, 2022')
    })

    it('handles "two years back" the same way', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })))
        const out = await annotateRelativeDates('We moved two years back',
            new Date('2023-06-15T00:00:00Z'), log)
        expect(out).toContain('2021')
    })

    // A sub-token match is not a resolution. Without this guard any phrase
    // containing a resolvable fragment silently returns that fragment's date.
    it('rejects a Duckling match that only covers a fragment of the phrase', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async () => [{ body: 'night', value: { type: 'value', value: '2022-03-27T00:00:00.000Z', grain: 'day' } }],
        })))
        const src = 'We met last saturday night'
        expect(await annotateRelativeDates(src, new Date('2022-03-27T00:00:00Z'), log)).toBe(src)
    })

    it('still uses Duckling for "a month ago", which it parses correctly', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async () => [{ body: 'a month ago', value: { type: 'value', value: '2022-02-26T00:00:00.000Z', grain: 'day' } }],
        })))
        const out = await annotateRelativeDates('I started a month ago',
            new Date('2022-03-27T00:00:00Z'), log)
        expect(out).toContain('February 26, 2022')
    })
})
