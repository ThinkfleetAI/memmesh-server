import { describe, it, expect } from 'vitest'

import {
    expectedCalibrationError,
    brierScore,
    OutcomePair,
} from '../../../src/app/chatbot/agent-memory/calibration-trend-service'

describe('calibration-trend scoring helpers', () => {
    describe('expectedCalibrationError', () => {
        it('returns null for an empty set (never a fake 0)', () => {
            expect(expectedCalibrationError([])).toBeNull()
        })

        it('is 0 for a perfectly calibrated set', () => {
            // In the 0.8 bin: 10 predictions at p=0.8, exactly 8 realized → |0.8-0.8|=0.
            const pairs: OutcomePair[] = [
                ...Array.from({ length: 8 }, () => ({ p: 0.8, o: 1 })),
                ...Array.from({ length: 2 }, () => ({ p: 0.8, o: 0 })),
            ]
            expect(expectedCalibrationError(pairs)).toBeCloseTo(0, 6)
        })

        it('measures the gap for an over-confident set', () => {
            // Claims 0.9 but only 50% come true → the single bin contributes |0.9-0.5|.
            const pairs: OutcomePair[] = [
                ...Array.from({ length: 5 }, () => ({ p: 0.9, o: 1 })),
                ...Array.from({ length: 5 }, () => ({ p: 0.9, o: 0 })),
            ]
            expect(expectedCalibrationError(pairs)).toBeCloseTo(0.4, 6)
        })

        it('weights bins by their population', () => {
            // 90 well-calibrated pairs in the 0.1 bin (realized ~0.1 → tiny error) +
            // 10 over-confident pairs in the 0.9 bin (|0.9-0|). Weighted: 0.1*0.9≈0.09.
            const pairs: OutcomePair[] = [
                ...Array.from({ length: 81 }, () => ({ p: 0.1, o: 0 })),
                ...Array.from({ length: 9 }, () => ({ p: 0.1, o: 1 })),
                ...Array.from({ length: 10 }, () => ({ p: 0.9, o: 0 })),
            ]
            // bin 0.1: meanP=0.1, meanO=0.1 → 0 ; bin 0.9: meanP=0.9, meanO=0 → 0.9
            // ECE = (90/100)*0 + (10/100)*0.9 = 0.09
            expect(expectedCalibrationError(pairs)).toBeCloseTo(0.09, 6)
        })

        it('puts p=1.0 in the last bin, not an empty overflow bin', () => {
            const pairs: OutcomePair[] = [{ p: 1, o: 1 }]
            // perfectly calibrated single point → 0, and no crash from an out-of-range index
            expect(expectedCalibrationError(pairs)).toBeCloseTo(0, 6)
        })
    })

    describe('brierScore', () => {
        it('returns null for an empty set', () => {
            expect(brierScore([])).toBeNull()
        })

        it('is 0 when probabilities match outcomes exactly', () => {
            expect(brierScore([{ p: 1, o: 1 }, { p: 0, o: 0 }])).toBeCloseTo(0, 6)
        })

        it('is 0.25 for a coin flip at p=0.5', () => {
            expect(brierScore([{ p: 0.5, o: 1 }, { p: 0.5, o: 0 }])).toBeCloseTo(0.25, 6)
        })

        it('is 1 for maximally wrong confident predictions', () => {
            expect(brierScore([{ p: 1, o: 0 }, { p: 0, o: 1 }])).toBeCloseTo(1, 6)
        })
    })
})
