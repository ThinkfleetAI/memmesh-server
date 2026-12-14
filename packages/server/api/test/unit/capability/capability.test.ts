import { describe, it, expect } from 'vitest'

import { defaultCapabilityRegistry, CapabilityKind } from '../../../src/app/capability'

// Fact lines exactly as the SEC brain emits them (see the Phase-0 retrieval probe).
const APPLE_FACTS = [
    '## sec-financial-facts\n\n[1] (fact, importance: 8) Apple Inc. (AAPL) — Net Income, FY2021: $94.68B [10-K] [sec-financials]',
    'Apple Inc. (AAPL) — Net Income, FY2022: $99.80B [10-K]',
]

describe('capability library — answer tools', () => {
    it('sec-lookup reads the exact reported figure', () => {
        const r = defaultCapabilityRegistry.answer(['lib:sec-lookup'], {
            question: 'According to its 10-K, what was Apple Inc. (AAPL) Net Income for fiscal year 2021? Give the reported figure.',
            contexts: APPLE_FACTS,
        })
        expect(r?.status).toBe('answered')
        expect(r?.status === 'answered' && r.answer).toBe('$94.68B')
        expect(r?.ref).toBe('lib:sec-lookup')
    })

    it('yoy-direction computes the correct direction from both figures (the LLM failure mode)', () => {
        const r = defaultCapabilityRegistry.answer(['lib:yoy-direction'], {
            question: "Did Apple Inc. (AAPL) Net Income increase or decrease from fiscal year 2021 to fiscal year 2022? Answer 'increase' or 'decrease' and give both figures.",
            contexts: APPLE_FACTS,
        })
        // $94.68B -> $99.80B is an INCREASE (the cheap LLM called this "decrease").
        expect(r?.status).toBe('answered')
        expect(r?.status === 'answered' && r.answer).toContain('increase')
        expect(r?.status === 'answered' && r.answer).toContain('$94.68B')
        expect(r?.status === 'answered' && r.answer).toContain('$99.80B')
    })

    it('ABSTAINS (returns null → LLM tail) when the fact is not present', () => {
        const r = defaultCapabilityRegistry.answer(['lib:sec-lookup'], {
            question: 'According to its 10-K, what was Tesla Inc. (TSLA) Net Income for fiscal year 2021? Give the reported figure.',
            contexts: APPLE_FACTS,
        })
        expect(r).toBeNull()
    })

    it('never mis-answers: yoy abstains if only one year is retrieved', () => {
        const r = defaultCapabilityRegistry.answer(['lib:yoy-direction'], {
            question: "Did Apple Inc. (AAPL) Net Income increase or decrease from fiscal year 2021 to fiscal year 2099? Answer 'increase' or 'decrease' and give both figures.",
            contexts: APPLE_FACTS,
        })
        expect(r).toBeNull()
    })

    it('catalog lists engine ingest resolvers + answer tools', () => {
        expect(defaultCapabilityRegistry.listByKind(CapabilityKind.ANSWER).map((d) => d.ref))
            .toEqual(['lib:sec-lookup', 'lib:yoy-direction'])
        expect(defaultCapabilityRegistry.get('lib:date-resolver')?.kind).toBe(CapabilityKind.INGEST)
        expect(defaultCapabilityRegistry.list().length).toBe(5)
    })
})
