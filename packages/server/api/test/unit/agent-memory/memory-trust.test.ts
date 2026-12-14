import { describe, expect, it } from 'vitest'

import {
    computeTrust,
    TRUST_ALPHA,
    TRUST_DOWN,
    TRUST_NEUTRAL,
    TRUST_UP,
    trustMultiplier,
} from '../../../src/app/chatbot/agent-memory/memory-trust'

describe('computeTrust — the signal we were collecting and discarding', () => {
    it('leaves an unrated memory exactly neutral', () => {
        // This is the property the whole design rests on. `addFeedback` has
        // been incrementing negativeRatingCount since the endpoint shipped and
        // nothing ever read it, so switching a consumer on has to be provably
        // inert for every row nobody has rated — which is every row in every
        // benchmark corpus we measure against.
        expect(computeTrust(0, 0)).toBe(TRUST_NEUTRAL)
        expect(computeTrust(null, null)).toBe(TRUST_NEUTRAL)
        expect(computeTrust(undefined, undefined)).toBe(TRUST_NEUTRAL)
    })

    it('moves down twice as fast as it moves up', () => {
        // Asymmetry is the point, not an accident of tuning. "This memory is
        // wrong" is a deliberate claim; "this was fine" is mostly the absence
        // of a complaint. Symmetric deltas would let a few idle upvotes cancel
        // a real correction and leave a known-wrong memory at the same rank.
        expect(TRUST_DOWN).toBe(2 * TRUST_UP)

        const upOne = computeTrust(1, 0) - TRUST_NEUTRAL
        const downOne = TRUST_NEUTRAL - computeTrust(0, 1)
        expect(downOne).toBeCloseTo(2 * upOne, 10)
    })

    it('reaches 0.2 at the three-downvote review threshold', () => {
        // addFeedback already treats 3 negatives as significant enough to flag
        // a memory for human review. Before this module that threshold produced
        // a log line and nothing else. Three downvotes must now be a visible
        // drop, not a note.
        expect(computeTrust(0, 3)).toBeCloseTo(0.2, 10)
    })

    it('clamps at both ends rather than running away', () => {
        // A brigaded memory must not reach a negative score and start sorting
        // ABOVE things again once the multiplier is applied, and a much-loved
        // one must not grow without bound.
        expect(computeTrust(0, 100)).toBe(0)
        expect(computeTrust(100, 0)).toBe(1)
        expect(computeTrust(1000, 1000)).toBeGreaterThanOrEqual(0)
        expect(computeTrust(1000, 1000)).toBeLessThanOrEqual(1)
    })

    it('treats negative counters as zero rather than trusting them', () => {
        // Counters should never go negative, but a bad backfill or a manual
        // UPDATE could do it, and a negative `neg` would INCREASE trust —
        // silently promoting exactly the rows an operator was trying to bury.
        expect(computeTrust(-5, 0)).toBe(TRUST_NEUTRAL)
        expect(computeTrust(0, -5)).toBe(TRUST_NEUTRAL)
    })
})

describe('trustMultiplier — how trust reaches the score', () => {
    it('is exactly 1 for an unrated memory, independent of TRUST_ALPHA', () => {
        // Short-circuited rather than computed, so this holds bit-for-bit at
        // any alpha and with no float error. That is what makes it safe to
        // ship on by default instead of behind a measurement flag.
        expect(trustMultiplier(0, 0)).toBe(1)
        expect(trustMultiplier(null, undefined)).toBe(1)
    })

    it('stays inside 1 ± TRUST_ALPHA at the extremes', () => {
        // The term augments the existing recency × importance × similarity
        // blend; it must never be able to overturn a clearly-more-relevant
        // result on its own. Bounded exactly like the Hebbian term above it.
        expect(trustMultiplier(100, 0)).toBeCloseTo(1 + TRUST_ALPHA, 10)
        expect(trustMultiplier(0, 100)).toBeCloseTo(1 - TRUST_ALPHA, 10)

        for (const [pos, neg] of [[1, 0], [0, 1], [3, 1], [1, 3], [7, 2]]) {
            const m = trustMultiplier(pos, neg)
            expect(m).toBeGreaterThanOrEqual(1 - TRUST_ALPHA)
            expect(m).toBeLessThanOrEqual(1 + TRUST_ALPHA)
        }
    })

    it('demotes a downvoted memory below an unrated one', () => {
        // The actual product behaviour under test: two memories that score
        // identically on relevance must no longer tie once a human has said
        // one of them is wrong.
        expect(trustMultiplier(0, 1)).toBeLessThan(trustMultiplier(0, 0))
        expect(trustMultiplier(0, 3)).toBeLessThan(trustMultiplier(0, 1))
    })

    it('promotes an upvoted memory above an unrated one', () => {
        expect(trustMultiplier(1, 0)).toBeGreaterThan(trustMultiplier(0, 0))
    })

    it('is monotone in each counter', () => {
        // Guards the curve against a future retune that accidentally makes a
        // fourth downvote help.
        let prev = trustMultiplier(0, 0)
        for (let neg = 1; neg <= 12; neg++) {
            const cur = trustMultiplier(0, neg)
            expect(cur).toBeLessThanOrEqual(prev)
            prev = cur
        }
        prev = trustMultiplier(0, 0)
        for (let pos = 1; pos <= 12; pos++) {
            const cur = trustMultiplier(pos, 0)
            expect(cur).toBeGreaterThanOrEqual(prev)
            prev = cur
        }
    })
})
