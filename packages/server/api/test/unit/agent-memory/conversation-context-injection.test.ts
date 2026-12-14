import { describe, expect, it } from 'vitest'

import {
    budgetForOccupancy,
    conversationTokens,
    contextDigestOf,
    preferDurable,
    renderStanding,
    standingSlice,
} from '../../../src/app/chatbot/agent-memory/conversation-context'

/**
 * The four things that make injected context worth its tokens.
 *
 * Every test here is written against a failure that actually happened: a fixed
 * budget that was wrong at both ends, the same block re-injected every turn, a
 * slice filled with transcripts, and a standing fact that was in memory,
 * searchable, and still never reached the agent.
 */

describe('budgetForOccupancy — the block gives way as the window fills', () => {
    const WINDOW = 200_000
    const CEILING = 1200

    it('spends the full ceiling on an empty window', () => {
        expect(budgetForOccupancy(0, WINDOW, CEILING)).toBe(CEILING)
    })

    it('shrinks monotonically as occupancy rises', () => {
        // The policy, not the numbers. A refactor that inverted this would look
        // perfectly reasonable in a diff.
        const at = (pct: number) => budgetForOccupancy((WINDOW * pct) / 100, WINDOW, CEILING)
        const points = [10, 50, 80, 95].map(at)
        for (let i = 1; i < points.length; i++) {
            expect(points[i]).toBeLessThan(points[i - 1])
        }
    })

    it('never reaches zero, because the alternative is the model guessing', () => {
        expect(budgetForOccupancy(WINDOW * 10, WINDOW, CEILING)).toBeGreaterThan(0)
        expect(budgetForOccupancy(0, 0, CEILING)).toBeGreaterThan(0)
    })

    it('measures a conversation whether it arrives as text or turns', () => {
        const text = 'hello world '.repeat(100)
        const turns = [{ role: 'user', text }, { role: 'assistant', text }]
        expect(conversationTokens(text)).toBeGreaterThan(0)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        expect(conversationTokens(turns as any)).toBe(conversationTokens(text) * 2)
    })
})

describe('standingSlice — the opposite curve, deliberately', () => {
    const WINDOW = 200_000

    it('carries MORE standing context as the window fills', () => {
        // A recalled memory competes with the working set and gives way. A
        // standing rule was stated once, thousands of tokens ago, and is most
        // at risk of being forgotten exactly when space is tightest.
        const at = (pct: number) => standingSlice((WINDOW * pct) / 100, WINDOW)
        expect(at(95)).toBeGreaterThanOrEqual(at(50))
        expect(at(50)).toBeGreaterThanOrEqual(at(10))
        expect(at(10)).toBeGreaterThan(0)
    })
})

describe('renderStanding — state it, and name what will not fit', () => {
    it('carries a short standing fact verbatim', () => {
        const { block, ids } = renderStanding(
            [{ id: 'm1', content: 'SaaS is memory-thinkfleet; the engine is thinkfleet-memory-engine' }],
            5,
        )
        expect(block).toContain('<standing-context>')
        expect(block).toContain('SaaS is memory-thinkfleet')
        expect(ids.has('m1')).toBe(true)
    })

    it('gates out a rule too long to repeat, and says how many', () => {
        // 21 of 24 rows typed as rules on a real corpus were audit reports and
        // entity schemas extracted wholesale. Those cannot ride every turn.
        const { block } = renderStanding(
            [
                { id: 'a', content: 'x'.repeat(4000) },
                { id: 'b', content: 'y'.repeat(4000) },
                { id: 'c', content: 'deploys never run on a Friday' },
            ],
            5,
        )
        expect(block).toContain('deploys never run on a Friday')
        expect(block).not.toContain('xxxxxxxxxx')
        expect(block).toContain('2 more standing item(s)')
        // The nudge: an agent that would not have queried memory is at least
        // told there is something to query.
        expect(block).toContain('search memory')
    })

    it('collapses newlines so one item stays one line', () => {
        const { block } = renderStanding([{ id: 'a', content: 'line one\nline two' }], 5)
        expect(block).toContain('line one line two')
    })

    it('renders nothing at all when nothing is short enough', () => {
        // Not an empty wrapper: a block that says nothing still costs tokens.
        expect(renderStanding([{ id: 'a', content: 'z'.repeat(9000) }], 5).block).toBe('')
        expect(renderStanding([], 5).block).toBe('')
    })

    it('reports the ids it used, so recall can avoid repeating them', () => {
        const { ids } = renderStanding(
            [{ id: 'm1', content: 'short' }, { id: 'm2', content: 'also short' }],
            5,
        )
        expect([...ids].sort()).toEqual(['m1', 'm2'])
    })
})

describe('preferDurable — knowledge before transcripts', () => {
    it('promotes rules and decisions over reasoning traces', () => {
        // 339 of 467 memories on the measured corpus were reasoning traces.
        // Relevance alone fills the budget with them.
        const ordered = preferDurable([
            { type: 'reasoning_trace' },
            { type: 'fact' },
            { type: 'rule' },
        ])
        expect(ordered.map((i) => i.type)).toEqual(['rule', 'fact', 'reasoning_trace'])
    })

    it('leaves relevance order alone inside a band', () => {
        const ordered = preferDurable([
            { type: 'rule', id: 1 },
            { type: 'rule', id: 2 },
            { type: 'rule', id: 3 },
        ] as { type: string, id: number }[])
        expect(ordered.map((i) => i.id)).toEqual([1, 2, 3])
    })
})

describe('contextDigestOf — silence when nothing changed', () => {
    it('is stable for the same block and different for a changed one', () => {
        expect(contextDigestOf('a block')).toBe(contextDigestOf('a block'))
        expect(contextDigestOf('a block')).not.toBe(contextDigestOf('a different block'))
    })
})
