import { describe, expect, it } from 'vitest'

import { deriveRetrievalQuery } from '../../../src/app/chatbot/agent-memory/conversation-context'

describe('deriveRetrievalQuery', () => {
    it('puts intent first, because intent describes the turn context is being fetched FOR', () => {
        const q = deriveRetrievalQuery('we were talking about the reranker', 'draft the renewal email')
        expect(q.indexOf('draft the renewal email')).toBeLessThan(q.indexOf('reranker'))
    })

    it('keeps only the recent turns, and keeps the live question last', () => {
        const turns = Array.from({ length: 20 }, (_, i) => ({ role: 'user', content: `turn ${i}` }))
        const q = deriveRetrievalQuery(turns)
        // Embedding a whole conversation returns its average topic, which is
        // not what anybody is asking about.
        expect(q).not.toContain('turn 0')
        expect(q).toContain('turn 19')
        expect(q.trim().endsWith('turn 19')).toBe(true)
    })

    it('drops the OLDEST text when the cap bites, never the live question', () => {
        const long = 'x'.repeat(2000)
        const q = deriveRetrievalQuery([
            { role: 'user', content: long },
            { role: 'user', content: 'what did we decide about Postgres?' },
        ])
        expect(q).toContain('what did we decide about Postgres?')
        expect(q.length).toBeLessThanOrEqual(600)
    })

    it('ignores empty turns rather than padding the query with blanks', () => {
        const q = deriveRetrievalQuery([
            { role: 'user', content: '   ' },
            { role: 'assistant', content: '' },
            { role: 'user', content: 'the renewal' },
        ])
        expect(q).toBe('the renewal')
    })

    it('accepts a plain string as well as turns', () => {
        expect(deriveRetrievalQuery('just a string')).toBe('just a string')
    })

    it('returns empty for empty input rather than throwing', () => {
        expect(deriveRetrievalQuery('')).toBe('')
        expect(deriveRetrievalQuery([])).toBe('')
    })
})
