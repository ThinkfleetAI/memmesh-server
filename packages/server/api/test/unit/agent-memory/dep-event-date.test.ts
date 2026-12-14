import { describe, expect, it } from 'vitest'

import { soleEventDate } from '../../../src/app/chatbot/agent-memory/dep-kg-writer-service'

describe('soleEventDate — dating dep edges without a model', () => {
    it('takes the resolved event date the annotator wrote into the prose', () => {
        // This is the EVENT date, not the session date. The memory's validFrom
        // is when the conversation happened; "yesterday" is a day earlier.
        expect(soleEventDate(
            '[2023-05-08] Caroline: I went to a support group yesterday (2023-05-07)'))
            .toBe('2023-05-07')
        expect(soleEventDate(
            '[2023-07-03] Caroline: Last week (2023-06-26) I went to a show'))
            .toBe('2023-06-26')
    })

    it('refuses when the turn carries more than one date', () => {
        // Observed in the corpus: "(2023-06-02)" and "(2020-06-09)", the second
        // a mis-resolution. With several dates there is no basis for deciding
        // which of the memory's triples belongs to which — and a misdated edge
        // is worse than an undated one. An undated edge is merely unhelpful on
        // a temporal question; a misdated edge is confidently wrong.
        expect(soleEventDate('school event (2023-06-02) and before that (2020-06-09)'))
            .toBeNull()
    })

    it('returns null when there is no date at all', () => {
        expect(soleEventDate('Caroline: I like pottery')).toBeNull()
        expect(soleEventDate('')).toBeNull()
        expect(soleEventDate(null)).toBeNull()
        expect(soleEventDate(undefined)).toBeNull()
    })

    it('rejects impossible calendar dates rather than passing them through', () => {
        expect(soleEventDate('happened on (2023-02-30)')).toBeNull()
        expect(soleEventDate('happened on (2023-13-01)')).toBeNull()
    })

    it('ignores date-shaped text that is not in the annotator\'s form', () => {
        // The annotator writes a parenthesised ISO date. A bare date in prose
        // was not resolved by us and carries no guarantee of being the event.
        expect(soleEventDate('I went on 2023-05-07 to the group')).toBeNull()
        expect(soleEventDate('[2023-05-08] Caroline: no parens here')).toBeNull()
    })
})
