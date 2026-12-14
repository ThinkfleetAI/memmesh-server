import { describe, expect, it } from 'vitest'

import { renderFact } from '../../../src/app/chatbot/agent-memory/kg-fact-index'

const edge = (over: Record<string, unknown> = {}) => ({
    id: 'e1',
    predicate: 'likes',
    subjectName: 'Caroline',
    objectName: 'Melanie',
    objectLiteral: null,
    sourceMemoryId: 'm1',
    projectId: 'p1',
    brainId: 'b1',
    ...over,
} as never)

describe('renderFact — what becomes a searchable sentence', () => {
    it('renders a triple as something an embedder can compare to a question', () => {
        expect(renderFact(edge())).toBe('Caroline likes Melanie')
    })

    // "participated_in" reads as noise to an embedder; the space matters.
    it('humanises snake_case predicates', () => {
        expect(renderFact(edge({ predicate: 'participated_in', objectName: 'charity race' })))
            .toBe('Caroline participated in charity race')
    })

    it('falls back to the literal object when there is no object entity', () => {
        expect(renderFact(edge({ objectName: null, objectLiteral: 'a Prius' })))
            .toBe('Caroline likes a Prius')
    })

    // These sit on nearly every memory — df close to N, IDF close to zero — so
    // indexing them produces sentences that match everything and distinguish
    // nothing.
    it('drops predicates that carry no information', () => {
        for (const p of ['about', 'sentiment', 'topic_domain', 'speech_act', 'mentions']) {
            expect(renderFact(edge({ predicate: p })), p).toBeNull()
        }
    })

    // objectLiteral can hold an entire conversational turn. One subject's
    // enumeration came back as 5,475 characters opening "Absolutely Jon. I'm
    // always here to cheer you on" — that is a transcript, not a fact.
    it('refuses an object long enough to be a whole turn', () => {
        expect(renderFact(edge({ objectName: null, objectLiteral: 'x'.repeat(200) }))).toBeNull()
    })

    it('refuses an edge with no usable subject or object', () => {
        expect(renderFact(edge({ subjectName: null }))).toBeNull()
        expect(renderFact(edge({ objectName: null, objectLiteral: null }))).toBeNull()
        expect(renderFact(edge({ objectName: null, objectLiteral: '   ' }))).toBeNull()
    })

    it('refuses a sentence too short to carry meaning', () => {
        expect(renderFact(edge({ subjectName: 'A', predicate: 'is', objectName: 'B' }))).toBeNull()
    })
})
