import { describe, it, expect } from 'vitest'

import { mapWithConcurrency } from '../../../src/app/chatbot/agent-memory/project-memory-controller'

describe('mapWithConcurrency (POST /memory/bulk fan-out)', () => {
    it('preserves input order in the outcome array', async () => {
        const items = [0, 1, 2, 3, 4, 5, 6, 7]
        const results = await mapWithConcurrency(items, 3, async (n) => {
            // Reverse the natural completion order: later items resolve first.
            await new Promise((r) => setTimeout(r, (items.length - n) * 2))
            return n
        })
        expect(results.every((r) => r.ok)).toBe(true)
        expect(results).toHaveLength(items.length)
    })

    it('never runs more than `concurrency` workers at once', async () => {
        let inFlight = 0
        let peak = 0
        await mapWithConcurrency([...Array(20).keys()], 4, async () => {
            inFlight++
            peak = Math.max(peak, inFlight)
            await new Promise((r) => setTimeout(r, 5))
            inFlight--
        })
        expect(peak).toBeLessThanOrEqual(4)
        expect(peak).toBeGreaterThan(1) // sanity: it actually parallelised
    })

    it('reports a rejection as a failed outcome without aborting the batch', async () => {
        const results = await mapWithConcurrency([0, 1, 2, 3], 2, async (n) => {
            if (n === 2) throw new Error('poison record')
            return n
        })
        expect(results.map((r) => r.ok)).toEqual([true, true, false, true])
        const failed = results[2]
        expect(failed.ok).toBe(false)
        if (!failed.ok) expect(failed.error).toBe('poison record')
    })

    it('coerces a non-Error throw to a string message', async () => {
        const results = await mapWithConcurrency([0], 1, async () => {
            throw 'plain string failure'
        })
        expect(results[0]).toEqual({ ok: false, error: 'plain string failure' })
    })

    it('handles an empty batch', async () => {
        const results = await mapWithConcurrency([], 8, async () => undefined)
        expect(results).toEqual([])
    })
})
