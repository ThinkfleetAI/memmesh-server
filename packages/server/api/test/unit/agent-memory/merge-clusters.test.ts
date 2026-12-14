import { describe, expect, it } from 'vitest'

import { buildClusters } from '../../../src/app/chatbot/agent-memory/memory-consolidator-service'

describe('buildClusters', () => {
    it('joins transitively related pairs into ONE cluster', () => {
        // {A,B} and {B,C} describe one three-member group. Treating them as two
        // clusters writes two survivors for one duplicate group and supersedes
        // B onto both — a dedup pass manufacturing duplicates.
        const clusters = buildClusters([{ a_id: 'A', b_id: 'B' }, { a_id: 'B', b_id: 'C' }], 8)
        expect(clusters).toHaveLength(1)
        expect([...clusters[0]].sort()).toEqual(['A', 'B', 'C'])
    })

    it('keeps unrelated pairs apart', () => {
        const clusters = buildClusters([{ a_id: 'A', b_id: 'B' }, { a_id: 'C', b_id: 'D' }], 8)
        expect(clusters).toHaveLength(2)
    })

    it('drops oversized clusters rather than truncating them', () => {
        // A 9-member chain at maxSize 8 is a topic, not a duplicate group.
        const chain = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']
        const pairs = chain.slice(0, -1).map((id, i) => ({ a_id: id, b_id: chain[i + 1] }))
        expect(buildClusters(pairs, 8)).toHaveLength(0)
        expect(buildClusters(pairs, 9)).toHaveLength(1)
    })

    it('orders the biggest cluster first, since the pass is capped by LLM calls', () => {
        const pairs = [
            { a_id: 'X', b_id: 'Y' },
            { a_id: 'A', b_id: 'B' }, { a_id: 'B', b_id: 'C' }, { a_id: 'C', b_id: 'D' },
        ]
        const clusters = buildClusters(pairs, 8)
        expect(clusters[0]).toHaveLength(4)
        expect(clusters[1]).toHaveLength(2)
    })

    it('handles an empty pair list', () => {
        expect(buildClusters([], 8)).toEqual([])
    })

    it('is stable when the same pair is reported twice', () => {
        const clusters = buildClusters([{ a_id: 'A', b_id: 'B' }, { a_id: 'A', b_id: 'B' }], 8)
        expect(clusters).toHaveLength(1)
        expect(clusters[0]).toHaveLength(2)
    })
})
