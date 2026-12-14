import { describe, it, expect } from 'vitest'

import {
    assembleMemoryWithinBudget,
    MemoryEntry,
} from '../../../src/app/chatbot/agent-memory/memory-token-budget'

function entry(over: Partial<MemoryEntry>): MemoryEntry {
    return {
        scope: 'project',
        type: 'fact',
        category: null,
        content: 'x',
        confidence: 0.9,
        importance: 5,
        source: null,
        ...over,
    }
}

describe('assembleMemoryWithinBudget — procedures', () => {
    it('lifts procedures into their own how-to section', () => {
        const out = assembleMemoryWithinBudget([
            entry({ type: 'fact', content: 'The customer is on the Pro plan' }),
            entry({
                type: 'procedure',
                category: 'refunds',
                content: 'Goal: Refund a duplicate charge\nSteps:\n1. Find the charge',
            }),
        ])
        expect(out).toContain('## Procedures (how this is done here)')
        expect(out).toContain('### refunds')
        expect(out).toContain('Goal: Refund a duplicate charge')
        // Facts still render in the ## Memory section.
        expect(out).toContain('## Memory')
        expect(out).toContain('The customer is on the Pro plan')
    })

    it('adds no Procedures section when there are none (backward compatible)', () => {
        const out = assembleMemoryWithinBudget([
            entry({ type: 'fact', content: 'A plain fact' }),
        ])
        expect(out).not.toContain('## Procedures')
        expect(out).toContain('## Memory')
    })

    it('returns a procedures-only block when there are no facts', () => {
        const out = assembleMemoryWithinBudget([
            entry({ type: 'procedure', content: 'Goal: Do the thing\nSteps:\n1. Go' }),
        ])
        expect(out).toContain('## Procedures (how this is done here)')
        expect(out).toContain('Goal: Do the thing')
    })
})

describe('assembleMemoryWithinBudget — failures + checklists', () => {
    it('lifts each reasoning type into its own labelled section', () => {
        const out = assembleMemoryWithinBudget([
            entry({ type: 'fact', content: 'The customer is on the Pro plan' }),
            entry({ type: 'procedure', content: 'Goal: Refund a duplicate charge' }),
            entry({
                type: 'failure',
                content: "Don't: retry the charge\nWhy it fails: it double-bills",
            }),
            entry({
                type: 'checklist',
                content: 'Verify: refund correctness\nChecks:\n1. Amount matches',
            }),
        ])!

        expect(out).toContain('## Procedures')
        expect(out).toContain('## Known dead ends')
        expect(out).toContain('## Verify before you finish')
        // Facts stay in the bullet list, not the reasoning block.
        expect(out).toContain('The customer is on the Pro plan')
        // The model should read approach -> dead ends -> checks, in that order.
        expect(out.indexOf('## Procedures')).toBeLessThan(out.indexOf('## Known dead ends'))
        expect(out.indexOf('## Known dead ends')).toBeLessThan(out.indexOf('## Verify before you finish'))
    })

    it('keeps all three reasoning types inside ONE shared envelope', () => {
        // The regression this guards: if each type reserved 40% independently,
        // three sections would promise 120% of the budget. Sized so that under a
        // SHARED envelope only the first section fits (~111 tokens of a 200
        // envelope, with no room for a second), while three independent 40%
        // claims would let all three in at ~333 tokens.
        const block = (type: string) => entry({ type, content: 'x'.repeat(350), importance: 5 })
        const budget = 500
        const envelope = Math.floor(budget * 0.4)
        const out = assembleMemoryWithinBudget(
            [block('procedure'), block('failure'), block('checklist')],
            { totalBudget: budget },
        )!
        expect(out).not.toBeNull()
        expect(Math.ceil(out.length / 3.5)).toBeLessThanOrEqual(envelope)
    })

    it('drops checks before the approach when the envelope runs out', () => {
        const block = (type: string) => entry({ type, content: 'x'.repeat(350), importance: 5 })
        // Input order deliberately inverted — priority must come from the
        // section order, not from how the caller happened to sort them.
        const out = assembleMemoryWithinBudget(
            [block('checklist'), block('failure'), block('procedure')],
            { totalBudget: 500 },
        )!
        expect(out).toContain('## Procedures')
        expect(out).not.toContain('## Verify before you finish')
    })
})
