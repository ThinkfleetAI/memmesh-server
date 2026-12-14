import { MemoryEntity, MemoryEntityType } from '@activepieces/shared'
import { describe, it, expect } from 'vitest'

import { Candidate, clusterCandidates, formatCrossBrainLinks } from '../../../src/app/mcp/cross-brain-resolver'

// The clusterer only reads id/type/canonicalName/aliases; the rest of MemoryEntity
// is irrelevant to identity resolution, so build minimal nodes and cast.
function candidate(
    tenant: string,
    id: string,
    type: MemoryEntityType,
    canonicalName: string,
    aliases: string[] = [],
): Candidate {
    return {
        tenantKey: tenant,
        platformId: 'local',
        projectId: tenant,
        brainId: `brain-${tenant}`,
        brainExternalId: tenant,
        entity: { id, type, canonicalName, aliases } as unknown as MemoryEntity,
    }
}

describe('clusterCandidates — cross-brain deterministic entity linking', () => {
    it('links the same person across two brains by canonical name', () => {
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.PERSON, 'Kevin Smith'),
            candidate('beta', 'b1', MemoryEntityType.PERSON, 'kevin  smith'), // case + whitespace differ
        ])
        expect(clusters).toHaveLength(1)
        expect(clusters[0].members).toHaveLength(2)
        expect(clusters[0].type).toBe(MemoryEntityType.PERSON)
        // Longest surface form wins as the label.
        expect(clusters[0].label).toBe('Kevin Smith')
        expect(new Set(clusters[0].members.map((m) => m.brainExternalId))).toEqual(new Set(['acme', 'beta']))
    })

    it('links via a shared email even when display names differ', () => {
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.PERSON, 'K. Smith', ['kevin@acme.com']),
            candidate('beta', 'b1', MemoryEntityType.PERSON, 'Kevin S.', ['kevin@acme.com']),
        ])
        expect(clusters).toHaveLength(1)
        expect(clusters[0].members.map((m) => m.entityId).sort()).toEqual(['a1', 'b1'])
    })

    it('links via alias overlap', () => {
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.PERSON, 'Katherine Jones', ['Kate']),
            candidate('beta', 'b1', MemoryEntityType.PERSON, 'Kate'),
        ])
        expect(clusters).toHaveLength(1)
    })

    it('links org-name punctuation variants across brains (real SEC-brain data)', () => {
        // Verbatim forms seen in the live SEC brain — extraction does not canonicalize
        // orgs, so these must still resolve to one company across brains.
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.ORG, 'Apple Inc.'),
            candidate('beta', 'b1', MemoryEntityType.ORG, 'Apple Inc'),
        ])
        expect(clusters).toHaveLength(1)
        expect(clusters[0].members).toHaveLength(2)
    })

    it('does NOT over-merge a distinct company that shares a leading token', () => {
        // "Apple Inc" and "Apple Hospitality REIT, Inc." both matched search=Apple but
        // are different entities — they must NOT cluster.
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.ORG, 'Apple Inc.'),
            candidate('beta', 'b1', MemoryEntityType.ORG, 'APPLE HOSPITALITY REIT, INC.'),
        ])
        expect(clusters).toHaveLength(0)
    })

    it('does NOT merge entities of different types that share a name', () => {
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.PERSON, 'Apollo'),
            candidate('beta', 'b1', MemoryEntityType.ORG, 'Apollo'),
        ])
        expect(clusters).toHaveLength(0)
    })

    it('does NOT emit a cluster for an entity present in only one tenant', () => {
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.PERSON, 'Kevin Smith'),
            candidate('acme', 'a2', MemoryEntityType.PERSON, 'Dana Lee'),
        ])
        expect(clusters).toHaveLength(0)
    })

    it('does NOT treat two nodes in the SAME tenant as a cross-brain link', () => {
        // Duplicate name inside one tenant — same store, not a cross-brain link.
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.PERSON, 'Kevin Smith'),
            candidate('acme', 'a2', MemoryEntityType.PERSON, 'Kevin Smith'),
        ])
        expect(clusters).toHaveLength(0)
    })

    it('spans three brains and ranks that cluster first', () => {
        const clusters = clusterCandidates([
            candidate('acme', 'a1', MemoryEntityType.PERSON, 'Kevin Smith'),
            candidate('beta', 'b1', MemoryEntityType.PERSON, 'Kevin Smith'),
            candidate('gamma', 'g1', MemoryEntityType.PERSON, 'Kevin Smith'),
            candidate('acme', 'a2', MemoryEntityType.ORG, 'Acme Corp'),
            candidate('beta', 'b2', MemoryEntityType.ORG, 'Acme Corp'),
        ])
        expect(clusters).toHaveLength(2)
        // 3-brain person cluster outranks the 2-brain org cluster.
        expect(clusters[0].label).toBe('Kevin Smith')
        expect(new Set(clusters[0].members.map((m) => m.brainExternalId)).size).toBe(3)
        expect(clusters[1].label).toBe('Acme Corp')
    })
})

describe('formatCrossBrainLinks', () => {
    it('returns empty string when there are no cross-brain links', () => {
        expect(formatCrossBrainLinks([])).toBe('')
    })

    it('renders one line per cluster with de-duplicated brain provenance', () => {
        const out = formatCrossBrainLinks([
            {
                label: 'Kevin Smith',
                type: MemoryEntityType.PERSON,
                members: [
                    { brainId: 'x', brainExternalId: 'acme', platformId: 'local', projectId: 'acme', entityId: 'a1', canonicalName: 'Kevin Smith' },
                    { brainId: 'y', brainExternalId: 'beta', platformId: 'local', projectId: 'beta', entityId: 'b1', canonicalName: 'Kevin Smith' },
                ],
            },
        ])
        expect(out).toContain('Linked across brains (1)')
        expect(out).toContain('Kevin Smith (person) — brains: acme, beta')
    })
})
