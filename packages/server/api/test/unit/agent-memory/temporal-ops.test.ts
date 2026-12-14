// Imported explicitly rather than relying on injected globals: whether
// `describe`/`it` exist depends on which vitest config resolves for the
// invocation, so this file collected under one command and failed with
// "describe is not defined" under another.
import { describe, expect, it } from 'vitest'

import {
    buildIntervalHint,
    daysBetween,
    eventDates,
    extractDates,
    humanizeDays,
    isIntervalQuestion,
    labelDates,
} from '../../../src/app/chatbot/agent-memory/temporal-ops'

const utc = (s: string): Date => new Date(`${s}T00:00:00.000Z`)

describe('isIntervalQuestion', () => {
    it('matches the question shapes that actually failed on LOCOMO', () => {
        for (const q of [
            'How many weeks passed between Maria adopting Coco and Shadow?',
            'How long did it take for Joanna to finish writing her book?',
            'After how many weeks did Tim reconnect with the fan from California?',
            'How many months passed between Andrew adopting Toby and Buddy?',
            'How many days did James plan to spend on his trip in Canada?',
            'How old is Melanie?',
        ]) {
            expect(isIntervalQuestion(q)).toBe(true)
        }
    })

    it('does NOT fire on single-date questions', () => {
        // These are the majority of temporal queries. Emitting a ladder for
        // them would add tokens to most searches to help a minority.
        for (const q of [
            'When did Melanie go to the museum?',
            'When did Caroline apply to adoption agencies?',
            'What did John do in August 2023?',
            'Which city was John in before traveling to Chicago?',
        ]) {
            expect(isIntervalQuestion(q)).toBe(false)
        }
    })
})

describe('extractDates', () => {
    it('reads every format the corpus uses', () => {
        expect(extractDates('[2023-08-06] Maria adopted Coco')).toEqual([utc('2023-08-06')])
        expect(extractDates('on 5 October, 2022 she baked')).toEqual([utc('2022-10-05')])
        expect(extractDates('on October 5, 2022 she baked')).toEqual([utc('2022-10-05')])
        expect(extractDates('Sept 9, 2021')).toEqual([utc('2021-09-09')])
    })

    it('drops impossible dates instead of rolling them over', () => {
        // Date.UTC(2023, 1, 31) silently becomes 3 March. A shifted date is
        // worse than a missing one — it would feed wrong arithmetic.
        expect(extractDates('31 February, 2023')).toEqual([])
        expect(extractDates('2023-02-31')).toEqual([])
        expect(extractDates('2023-13-01')).toEqual([])
    })

    it('returns nothing for undated text', () => {
        expect(extractDates('Melanie likes pottery')).toEqual([])
    })
})

describe('labelDates', () => {
    it('marks which date was SAID and which one HAPPENED', () => {
        // The exact memory the answerer misread. Both dates were present and
        // neither was marked, so choosing between them was a coin flip.
        const raw = '[2023-08-11] Maria: I got a puppy two weeks ago (2023-07-28)! Her name\'s Coco'
        const labelled = labelDates(raw)
        expect(labelled).toContain('[said 2023-08-11]')
        expect(labelled).toContain('(occurred 2023-07-28)')
    })

    it('leaves memories with only one date readable and unchanged in meaning', () => {
        expect(labelDates('[2023-08-13] Maria: Her name is Shadow!'))
            .toBe('[said 2023-08-13] Maria: Her name is Shadow!')
        expect(labelDates('Melanie likes pottery')).toBe('Melanie likes pottery')
    })

    it('only labels a LEADING stamp, not a date mid-sentence in brackets', () => {
        const s = 'Maria adopted a dog [see 2023-08-11] per the shelter record'
        expect(labelDates(s)).toBe(s)
    })

    it('does not disturb date extraction', () => {
        // eventDates runs on either form, so labelling cannot break the
        // arithmetic that depends on it.
        const raw = '[2023-08-11] got a puppy two weeks ago (2023-07-28)'
        expect(eventDates(labelDates(raw))).toEqual(eventDates(raw))
        expect(eventDates(raw)).toEqual([utc('2023-07-28')])
    })
})

describe('daysBetween / humanizeDays', () => {
    it('computes the gap the LLM got wrong', () => {
        // The measured failure: the model called this "three weeks".
        expect(daysBetween(utc('2023-08-06'), utc('2023-08-11'))).toBe(5)
        expect(humanizeDays(5)).toBe('5 days')
    })

    it('always keeps the exact day count alongside the rounded phrase', () => {
        // Rounding WITHOUT the exact figure is how "5 days" became "three
        // weeks". The precise number must survive every branch.
        expect(humanizeDays(14)).toContain('14 days')
        expect(humanizeDays(14)).toContain('2 weeks')
        expect(humanizeDays(90)).toContain('90 days')
        expect(humanizeDays(365)).toContain('365 days')
        expect(humanizeDays(3650)).toContain('3650 days')
    })

    it('handles the degenerate cases', () => {
        expect(humanizeDays(0)).toBe('same day')
        expect(humanizeDays(1)).toBe('1 day')
        expect(humanizeDays(-5)).toBe('5 days')
    })
})

describe('buildIntervalHint', () => {
    const results = [
        { content: '[2023-08-06] Maria: I adopted Coco today!' },
        { content: '[2023-08-11] Maria: Shadow came home this week.' },
    ]

    it('supplies the arithmetic for an interval question', () => {
        const hint = buildIntervalHint(
            'How many weeks passed between Maria adopting Coco and Shadow?',
            results,
        )
        expect(hint).not.toBeNull()
        expect(hint).toContain('2023-08-06')
        expect(hint).toContain('2023-08-11')
        expect(hint).toContain('5 days')
    })

    it('stays silent on non-interval questions', () => {
        expect(buildIntervalHint('When did Maria adopt Coco?', results)).toBeNull()
    })

    it('stays silent when there is no interval to report', () => {
        // One date is not an interval, and no dates at all certainly is not.
        expect(buildIntervalHint('How long between them?', [results[0]])).toBeNull()
        expect(buildIntervalHint('How long between them?', [])).toBeNull()
        expect(buildIntervalHint('How long?', [{ content: 'no dates here' }])).toBeNull()
    })

    it('deduplicates repeated dates and orders chronologically', () => {
        const hint = buildIntervalHint('How long between these?', [
            { content: '[2023-08-11] later event' },
            { content: '[2023-08-06] earlier event' },
            { content: '[2023-08-06] the same day again' },
        ])
        const body = hint ?? ''
        expect(body.indexOf('2023-08-06')).toBeLessThan(body.indexOf('2023-08-11'))
        // Count LADDER ENTRIES, not raw occurrences — the date also appears
        // inside each excerpt and again in the span line, so a naive substring
        // count says 3 for a correctly deduplicated ladder.
        const rungs = body.split('\n').filter(l => l.startsWith('- 2023-08-06'))
        expect(rungs).toHaveLength(1)
    })

    it('surfaces the RESOLVED adoption dates, not the conversation stamps', () => {
        // Verbatim from the retrieved context of the real LOCOMO question
        // "How many weeks passed between Maria adopting Coco and Shadow?".
        // The answerer replied "Three weeks... on August 6 and August 11" —
        // neither of which is an adoption date anywhere in the evidence.
        //
        // The evidence states Coco on 28 July and Shadow on 6 August, both as
        // resolved parentheticals inside turns stamped 11 and 13 August. So the
        // interval is 9 DAYS. Note the benchmark gold says "two weeks", which
        // this evidence does not support — asserting the gold here would encode
        // a coincidence (28 July to the 13 August *conversation* is 16 days)
        // rather than correct arithmetic. Assert what is defensible: the right
        // dates, the right gap, and no unrelated people.
        const retrieved = [
            { content: '[2023-08-11] Maria: Hey John! Guess what - I got a puppy two weeks ago (2023-07-28)! Her name\'s Coco and she\'s adorable.' },
            { content: '[2023-08-13] Maria: On another note, I just adopted this cute pup from a shelter last week (2023-08-06). She brings so much joy!' },
            { content: '[2023-10-19] Andrew: Thanks! He\'s doing great in his new home.' },
            { content: 'Jolene adopted Susie two years ago (1 August 2021) when she was feeling lonely.' },
        ]
        const hint = buildIntervalHint(
            'How many weeks passed between Maria adopting Coco and Shadow?',
            retrieved,
        ) ?? ''

        // Resolved event dates win over the bracket stamps they sit inside.
        // Assert on the ladder RUNGS: the stamps still appear inside each
        // excerpt, which is deliberate — the excerpt is provenance, and a
        // reader needs to see the turn the date was resolved from.
        const rungs = hint.split('\n').filter(l => l.startsWith('- 2023-'))
            .map(l => l.slice(2, 12))
        expect(rungs).toContain('2023-07-28')
        expect(rungs).toContain('2023-08-06')
        expect(rungs).not.toContain('2023-08-11')
        expect(rungs).not.toContain('2023-08-13')
        // The true interval between the two adoptions.
        expect(hint).toContain('9 days')
        // Other people's adoptions must not pollute the ladder.
        expect(hint).not.toContain('2021-08-01')
        expect(hint).not.toContain('2023-10-19')
    })

    it('caps a long ladder by RELEVANCE and reports the span it actually shows', () => {
        // Results arrive rank-ordered, so the cap keeps the best-ranked dates
        // rather than the chronological extremes. Selecting extremes is what
        // dropped Coco's adoption date out of the real ladder.
        const many = Array.from({ length: 20 }, (_, i) =>
            ({ content: `[2023-01-${String(i + 1).padStart(2, '0')}] event ${i}` }))
        const hint = buildIntervalHint('How many days between all of these?', many) ?? ''

        expect(hint).toContain('lower-ranked date(s) not shown')
        // Top 8 by rank are the first 8, displayed chronologically.
        expect(hint).toContain('2023-01-01 to 2023-01-08')
        expect(hint).toContain('7 days')
        expect(hint).not.toContain('2023-01-20')
        // The reported span must match the ladder's own endpoints — quoting a
        // span whose ends are not visible reads as a contradiction.
        const rungs = hint.split('\n').filter(l => l.startsWith('- 2023-'))
        expect(rungs).toHaveLength(8)
    })
})
