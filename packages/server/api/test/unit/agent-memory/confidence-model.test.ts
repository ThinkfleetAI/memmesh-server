import { describe, expect, it } from 'vitest'

import {
    CONFIDENCE_FLOOR,
    CORROBORATION_CAP,
    HUMAN_CONFIRMED_FLOOR,
    hasEvidence,
    recomputeConfidence,
} from '../../../src/app/chatbot/agent-memory/confidence-model'

const NO_EVIDENCE = { corroborations: 0, positiveRatings: 0, negativeRatings: 0 }

describe('recomputeConfidence', () => {
    it('leaves an un-evidenced memory exactly where it was', () => {
        // The whole corpus sits at 1.0 today. If this pass moved un-evidenced
        // rows at all, it would push every one of them under the token
        // budgeter's 0.7 filter and silently empty the context window.
        expect(recomputeConfidence({ current: 1, humanConfirmed: false, ...NO_EVIDENCE })).toBe(1)
        expect(recomputeConfidence({ current: 0.42, humanConfirmed: false, ...NO_EVIDENCE })).toBe(0.42)
    })

    it('raises confidence for independent corroboration', () => {
        const once = recomputeConfidence({ current: 0.5, corroborations: 1, positiveRatings: 0, negativeRatings: 0, humanConfirmed: false })
        const twice = recomputeConfidence({ current: 0.5, corroborations: 2, positiveRatings: 0, negativeRatings: 0, humanConfirmed: false })
        expect(once).toBeGreaterThan(0.5)
        expect(twice).toBeGreaterThan(once)
    })

    it('saturates corroboration so the most repetitive fact is not the most trusted', () => {
        const atCap = recomputeConfidence({ current: 0.3, corroborations: CORROBORATION_CAP, positiveRatings: 0, negativeRatings: 0, humanConfirmed: false })
        const wayPastCap = recomputeConfidence({ current: 0.3, corroborations: 500, positiveRatings: 0, negativeRatings: 0, humanConfirmed: false })
        expect(wayPastCap).toBe(atCap)
    })

    it('lets a downvote outweigh an upvote', () => {
        const up = recomputeConfidence({ current: 0.5, corroborations: 0, positiveRatings: 1, negativeRatings: 0, humanConfirmed: false })
        const down = recomputeConfidence({ current: 0.5, corroborations: 0, positiveRatings: 0, negativeRatings: 1, humanConfirmed: false })
        expect(up).toBeGreaterThan(0.5)
        expect(down).toBeLessThan(0.5)
        expect(0.5 - down).toBeGreaterThan(up - 0.5)
    })

    it('will not push a human-confirmed memory out of the context window', () => {
        const hammered = recomputeConfidence({
            current: 0.9, corroborations: 0, positiveRatings: 0, negativeRatings: 50, humanConfirmed: true,
        })
        expect(hammered).toBeGreaterThanOrEqual(HUMAN_CONFIRMED_FLOOR)
        // ... but an unconfirmed one absolutely can be pushed down.
        const unconfirmed = recomputeConfidence({
            current: 0.9, corroborations: 0, positiveRatings: 0, negativeRatings: 50, humanConfirmed: false,
        })
        expect(unconfirmed).toBeLessThan(HUMAN_CONFIRMED_FLOOR)
    })

    it('never reaches zero, because zero is indistinguishable from deleted', () => {
        const r = recomputeConfidence({
            current: 0.05, corroborations: 0, positiveRatings: 0, negativeRatings: 9999, humanConfirmed: false,
        })
        expect(r).toBeGreaterThanOrEqual(CONFIDENCE_FLOOR)
    })

    it('stays within [floor, 1] and never returns NaN', () => {
        const cases = [
            { current: Number.NaN, corroborations: 3, positiveRatings: 2, negativeRatings: 0, humanConfirmed: false },
            { current: 5, corroborations: 99, positiveRatings: 99, negativeRatings: 0, humanConfirmed: false },
            { current: -3, corroborations: 0, positiveRatings: 0, negativeRatings: 4, humanConfirmed: false },
        ]
        for (const c of cases) {
            const r = recomputeConfidence(c)
            expect(Number.isFinite(r)).toBe(true)
            expect(r).toBeGreaterThanOrEqual(CONFIDENCE_FLOOR)
            expect(r).toBeLessThanOrEqual(1)
        }
    })
})

describe('hasEvidence', () => {
    it('gates the pass to rows that actually carry a signal', () => {
        expect(hasEvidence(NO_EVIDENCE)).toBe(false)
        expect(hasEvidence({ ...NO_EVIDENCE, corroborations: 1 })).toBe(true)
        expect(hasEvidence({ ...NO_EVIDENCE, negativeRatings: 1 })).toBe(true)
    })
})
