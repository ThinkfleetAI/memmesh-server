import {
    GraphTraversalEdge,
    MemoryEntity,
    MemoryEntityType,
    MemoryScope,
} from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import {
    collectOrgChain,
    ORG_HIERARCHY_PREDICATES,
    ORG_REPORTING_PREDICATE,
} from '../../../../src/app/chatbot/agent-memory/memory-graph-helpers'

/**
 * WS1 — org-unit rollup. `collectOrgChain` reduces a graph traversal (seeded
 * on a person/org, filtered to the membership predicates) to the ordered chain
 * of ORG entities the seed belongs to. These tests pin the inheritance axis:
 * membership cascades, reporting lines do NOT, and only ORG-typed targets count.
 */

const T = '2026-01-01T00:00:00.000Z'

function entity(id: string, type: MemoryEntityType, name: string): MemoryEntity {
    return {
        id,
        platformId: 'p1',
        projectId: null,
        locationId: null,
        chatbotId: null,
        chatIdentityId: null,
        scope: MemoryScope.PROJECT,
        type,
        canonicalName: name,
        aliases: [],
        description: null,
        metadata: null,
        validFrom: T,
        validTo: null,
        supersededById: null,
        created: T,
        updated: T,
    } as MemoryEntity
}

const org = (id: string, name: string): MemoryEntity => entity(id, MemoryEntityType.ORG, name)

function edge(predicate: string, object: MemoryEntity | null, hop: number): GraphTraversalEdge {
    return {
        id: `e-${predicate}-${hop}-${object?.id ?? 'lit'}`,
        subject: entity('seed', MemoryEntityType.PERSON, 'Seed'),
        predicate,
        object,
        objectLiteral: object ? null : 'literal',
        weight: 1,
        validFrom: T,
        validTo: null,
        sourceMemoryId: null,
        hop,
    }
}

describe('collectOrgChain', () => {
    it('returns the org chain closest-first across member_of then part_of', () => {
        const team = org('team', 'Payments Team')
        const division = org('div', 'Fintech Division')
        const company = org('co', 'Acme Corp')
        const edges = [
            edge('member_of', team, 1),
            edge('part_of', division, 2),
            edge('part_of', company, 3),
        ]
        expect(collectOrgChain(edges).map((o) => o.id)).toEqual(['team', 'div', 'co'])
    })

    it('keeps only ORG-typed objects (a member_of into a project is ignored)', () => {
        const team = org('team', 'Payments Team')
        const project = entity('proj', MemoryEntityType.PROJECT, 'Checkout Rewrite')
        const edges = [
            edge('member_of', team, 1),
            edge('member_of', project, 1),
        ]
        expect(collectOrgChain(edges).map((o) => o.id)).toEqual(['team'])
    })

    it('does NOT inherit along reports_to — a reporting line is not a data boundary', () => {
        const manager = org('mgr-org', 'Manager Org')
        const edges = [edge(ORG_REPORTING_PREDICATE, manager, 1)]
        expect(collectOrgChain(edges)).toHaveLength(0)
    })

    it('dedupes an org reached by two paths to its nearest hop', () => {
        const company = org('co', 'Acme Corp')
        const edges = [
            edge('part_of', company, 3),
            edge('part_of', company, 2),
        ]
        const chain = collectOrgChain(edges)
        expect(chain).toHaveLength(1)
        expect(chain[0].id).toBe('co')
    })

    it('ignores object-literal membership edges and returns empty for no edges', () => {
        expect(collectOrgChain([])).toEqual([])
        expect(collectOrgChain([edge('member_of', null, 1)])).toEqual([])
    })

    it('reserves member_of and part_of as the membership vocabulary', () => {
        expect([...ORG_HIERARCHY_PREDICATES]).toEqual(['member_of', 'part_of'])
        expect(ORG_HIERARCHY_PREDICATES).not.toContain(ORG_REPORTING_PREDICATE)
    })
})
