import { describe, it, expect } from 'vitest'

import { parseTimeWindowLocal } from '../../../src/app/chatbot/agent-memory/temporal-parse-client'

/** Windows are half-open [start, end); assert on the ISO date part. */
function span(q: string): [string, string] | null {
    const w = parseTimeWindowLocal(q)
    return w ? [w.start.toISOString().slice(0, 10), w.end.toISOString().slice(0, 10)] : null
}

describe('parseTimeWindowLocal — the phrasings that actually fail', () => {
    // Every one of these is a real time-pinned LOCOMO question we got wrong.
    // Retrieval ignored the date on all of them.
    it('resolves an exact day to a one-day window', () => {
        expect(span('Which recreational activity was James pursuing on March 16, 2022?'))
            .toEqual(['2022-03-16', '2022-03-17'])
        expect(span('What was Sam doing on December 4, 2023?'))
            .toEqual(['2023-12-04', '2023-12-05'])
    })

    it('resolves "beginning of <month> <year>" to the first third', () => {
        expect(span('What project was Jolene working on in the beginning of January 2023?'))
            .toEqual(['2023-01-01', '2023-01-11'])
    })

    it('resolves "last week of <month>" to the final stretch', () => {
        expect(span('Where was Calvin located in the last week of October 2023?'))
            .toEqual(['2023-10-22', '2023-11-01'])
    })

    it('resolves "first weekend of <month>"', () => {
        expect(span('What was Dave doing in the first weekend of October 2023?'))
            .toEqual(['2023-10-01', '2023-10-08'])
    })

    it('resolves a bare month to the whole month', () => {
        expect(span('What fun activity did Evan mention doing in July 2023?'))
            .toEqual(['2023-07-01', '2023-08-01'])
        expect(span('Which city was Calvin visiting in August 2023?'))
            .toEqual(['2023-08-01', '2023-09-01'])
    })

    it('resolves seasons, with winter spanning the year boundary', () => {
        // Unqualified seasons span the whole thing...
        expect(span('What did he do in summer 2023?'))
            .toEqual(['2023-06-01', '2023-09-01'])
        expect(span('What did he do in winter 2022?'))
            .toEqual(['2022-12-01', '2023-03-01'])
        // ...but "towards the end of" narrows to the final third. Duckling
        // drops that qualifier and returns the whole season, which is 3x wider
        // than the question asked for — this is one of the cases local owns.
        expect(span('What happened towards the end of summer 2023?'))
            .toEqual(['2023-08-01', '2023-09-01'])
    })

    it('falls back to a bare year only when nothing more specific is present', () => {
        expect(span('When did John take a road trip in 2022?'))
            .toEqual(['2022-01-01', '2023-01-01'])
    })
})

describe('parseTimeWindowLocal — precedence and non-matches', () => {
    it('prefers the specific phrase over the bare year inside it', () => {
        // "January 2023" must not be swallowed by the bare-year rule.
        expect(span('in the beginning of January 2023')).toEqual(['2023-01-01', '2023-01-11'])
        expect(span('on March 16, 2022')).toEqual(['2022-03-16', '2022-03-17'])
    })

    it('returns null when the question pins no time', () => {
        for (const q of [
            'What kind of dance piece did Gina perform?',
            'Who is Anthony?',
            'How many musical instruments do I own?',
            '',
        ]) {
            expect(parseTimeWindowLocal(q), q).toBeNull()
        }
    })

    it('does not invent a window from a relative phrase it cannot anchor', () => {
        // Relative forms need a reference date this tier does not have.
        // Guessing one silently shifts the window — that is Duckling's job.
        expect(parseTimeWindowLocal('What did I do last month?')).toBeNull()
        expect(parseTimeWindowLocal('How many times did I bake in the past two weeks?')).toBeNull()
    })

    it('produces half-open windows so adjacent months cannot double-count', () => {
        const jan = parseTimeWindowLocal('January 2023')!
        const feb = parseTimeWindowLocal('February 2023')!
        expect(jan.end.getTime()).toBe(feb.start.getTime())
    })
})

describe('parseTimeWindowLocal — qualifiers Duckling drops', () => {
    // Measured against the live sidecar: Duckling returns "summer" for
    // "towards the end of summer 2023" — a window 3x wider than the question
    // asked for. These are the cases the local parser has to own.
    it('narrows a season by its leading qualifier', () => {
        const late = parseTimeWindowLocal('What happened towards the end of summer 2023?')!
        const whole = parseTimeWindowLocal('What happened in summer 2023?')!
        expect(late.start.getTime()).toBeGreaterThan(whole.start.getTime())
        expect(late.end.getTime()).toBe(whole.end.getTime())
        // roughly the final third, not the whole season
        const lateSpan = late.end.getTime() - late.start.getTime()
        const wholeSpan = whole.end.getTime() - whole.start.getTime()
        expect(lateSpan).toBeLessThan(wholeSpan * 0.45)
    })

    it('narrows to the beginning of a season', () => {
        const early = parseTimeWindowLocal('early summer 2023')!
        const whole = parseTimeWindowLocal('summer 2023')!
        expect(early.start.getTime()).toBe(whole.start.getTime())
        expect(early.end.getTime()).toBeLessThan(whole.end.getTime())
    })

    it('still resolves an unqualified season to the whole span', () => {
        const w = parseTimeWindowLocal('summer 2023')!
        expect(w.start.toISOString().slice(0, 10)).toBe('2023-06-01')
        expect(w.end.toISOString().slice(0, 10)).toBe('2023-09-01')
    })
})
