import { describe, expect, it } from 'vitest'

import {
    buildPrompt,
    parseExtraction,
} from '../../../src/app/chatbot/agent-memory/session-extraction-service'
import { normaliseDate } from '../../../src/app/chatbot/agent-memory/session-extraction-writer'

describe('parseExtraction — model output is untrusted', () => {
    const ok = JSON.stringify({
        entities: [{ name: 'Prius', type: 'product', description: 'A hybrid car made by Toyota', isa: 'car' }],
        facts: [{ turn: 5, subject: 'John', predicate: 'resumed playing', object: 'drums', date: '2022-02' }],
    })

    it('parses a clean response', () => {
        const r = parseExtraction(ok)
        expect(r.entities[0]).toEqual({
            name: 'Prius', type: 'product',
            description: 'A hybrid car made by Toyota', isa: 'car',
        })
        // Predicates are normalised so "resumed playing" and "resumed  playing"
        // are the same edge label.
        expect(r.facts[0].predicate).toBe('resumed_playing')
        expect(r.facts[0].object).toBe('drums')
    })

    it('survives a code fence', () => {
        expect(parseExtraction('```json\n' + ok + '\n```').facts).toHaveLength(1)
    })

    // Models prepend explanation despite being told not to, and a leading
    // sentence makes a naive JSON.parse fail on the whole response.
    it('survives a prose preamble', () => {
        expect(parseExtraction('Here is what I found:\n' + ok).facts).toHaveLength(1)
    })

    it('returns empty rather than throwing on junk', () => {
        for (const bad of ['', 'not json at all', '{', '{"entities":']) {
            expect(parseExtraction(bad), bad).toEqual({ entities: [], facts: [] })
        }
    })

    // A fact missing any leg is not a fact; writing it would create an edge
    // pointing at nothing.
    it('drops incomplete facts', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [],
            facts: [
                { turn: 1, subject: 'John', predicate: 'likes' },
                { turn: 2, subject: '', predicate: 'likes', object: 'drums' },
                { turn: 3, subject: 'John', predicate: 'likes', object: 'drums' },
            ],
        }))
        expect(r.facts).toHaveLength(1)
        expect(r.facts[0].object).toBe('drums')
    })

    it('drops entities with no usable name', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [{ name: '' }, { name: 'X' }, { name: 'Toyota', type: 'org' }],
            facts: [],
        }))
        expect(r.entities.map((e) => e.name)).toEqual(['Toyota'])
    })

    it('leaves date and isa unset rather than empty strings', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [{ name: 'Toyota', type: 'org', description: '  ', isa: '' }],
            facts: [{ turn: 0, subject: 'a', predicate: 'b', object: 'c', date: '   ' }],
        }))
        expect(r.entities[0].description).toBeUndefined()
        expect(r.entities[0].isa).toBeUndefined()
        expect(r.facts[0].date).toBeUndefined()
    })
})

describe('buildPrompt — the rules that earn their place', () => {
    const p = buildPrompt('2022-03-27')

    it('anchors relative dates to the session date', () => {
        expect(p).toContain('2022-03-27')
        expect(p).toMatch(/SESSION DATE/)
    })

    // The single most common failure this replaces.
    it('instructs cross-turn referent resolution', () => {
        expect(p.toLowerCase()).toContain('resolve referents')
        expect(p.toLowerCase()).toContain('drums')
    })

    it('forbids generalisation', () => {
        expect(p).toContain('Prius')
        expect(p.toLowerCase()).toContain('never generalise')
    })

    // Descriptions are shared across brains, so one mentioning a person leaks
    // that person into every other tenant that sees the entity. Asserting on
    // the RULE rather than one sentence, so rewording the prompt does not fail
    // a test that is meant to protect a property.
    it('forbids putting people into shared descriptions', () => {
        const low = p.toLowerCase()
        expect(low).toContain('name no one')
        expect(low).toContain('shared across brains')
        expect(low).toContain('leave description empty')
    })

    // A dog filed as a person breaks person-scoped retrieval.
    it('states that only humans are type person', () => {
        expect(p.toLowerCase()).toContain('only human beings are type "person"')
    })

    it('refuses to invent dates for vague phrases', () => {
        expect(p.toLowerCase()).toContain('lately')
        expect(p.toLowerCase()).toContain('recently')
    })
})

describe('defects found in the first live run', () => {
    // Max and Daisy — two dogs — came back as type "person" with isa "dog".
    // `type` gates person-scoped retrieval, so a dog filed as a person is a
    // correctness bug, not a tidiness one.
    it('does not file an animal as a person', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [
                { name: 'Max', type: 'person', isa: 'dog' },
                { name: 'Daisy', type: 'person', isa: 'puppy' },
                { name: 'John', type: 'person', isa: 'person' },
            ],
            facts: [],
        }))
        expect(r.entities.map((e) => [e.name, e.type])).toEqual([
            ['Max', 'concept'], ['Daisy', 'concept'], ['John', 'person'],
        ])
    })

    it('coerces an unknown type to concept rather than storing it', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [{ name: 'X-thing', type: 'gizmo' }], facts: [],
        }))
        expect(r.entities[0].type).toBe('concept')
    })

    // Shared entities are visible across brains, so a description naming a
    // speaker leaks that speaker into every tenant that sees the entity.
    // Observed live: a `product` entity described as "online community where
    // James created an avatar".
    it('strips a shared-entity description that names a speaker', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [{
                name: 'gaming platform', type: 'product',
                description: 'Online community where James created an avatar',
            }],
            facts: [],
        }), ['James', 'John'])
        expect(r.entities[0].description).toBeUndefined()
    })

    it('keeps a shared-entity description that names no one', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [{
                name: 'gaming platform', type: 'product',
                description: 'An online gaming community',
            }],
            facts: [],
        }), ['James', 'John'])
        expect(r.entities[0].description).toBe('An online gaming community')
    })

    // A person's own description belongs to them and is stored with their data,
    // so naming them there is correct rather than a leak.
    it('keeps a person description even though it names the person', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [{
                name: 'John', type: 'person', isa: 'person',
                description: 'John uses gaming to manage stress',
            }],
            facts: [],
        }), ['James', 'John'])
        expect(r.entities[0].description).toBe('John uses gaming to manage stress')
    })

    it('does not treat a substring of a longer word as a speaker mention', () => {
        const r = parseExtraction(JSON.stringify({
            entities: [{ name: 'jam', type: 'product', description: 'A jamming session tool' }],
            facts: [],
        }), ['Jam'])
        expect(r.entities[0].description).toBe('A jamming session tool')
    })
})

describe('normaliseDate — what reaches a timestamp column', () => {
    it('accepts the grains the prompt asks for', () => {
        expect(normaliseDate('2022-03-27')).toBe('2022-03-27T00:00:00.000Z')
        // A month-grain answer becomes the first of that month: the
        // conventional reading, and what the answerer will quote.
        expect(normaliseDate('2022-02')).toBe('2022-02-01T00:00:00.000Z')
        expect(normaliseDate('2022')).toBe('2022-01-01T00:00:00.000Z')
    })

    // An unparseable string reaching a timestamptz column fails the whole
    // insert, losing a fact that was otherwise correct.
    it('rejects anything else rather than passing it through', () => {
        for (const bad of ['last month', 'Feb 2022', '', '2022-13-45x', 'soon']) {
            expect(normaliseDate(bad), bad).toBeUndefined()
        }
    })
})
