import { describe, expect, it } from 'vitest'
import type { Location, LocationNode } from '@thinkfleet/engagement-core'

/**
 * Tree-building logic the service uses. We inline the algorithm here
 * because the real service requires a TypeORM connection (integration
 * test territory). This unit test pins the pure data-shape transform.
 */
function buildTree(flat: Location[]): LocationNode[] {
    const byId = new Map<string, LocationNode>()
    for (const loc of flat) {
        byId.set(loc.id, { ...loc, children: [] })
    }
    const roots: LocationNode[] = []
    for (const node of byId.values()) {
        if (node.parentLocationId && byId.has(node.parentLocationId)) {
            byId.get(node.parentLocationId)!.children.push(node)
        }
        else {
            roots.push(node)
        }
    }
    return roots
}

const loc = (id: string, parentLocationId: string | null, name: string): Location => ({
    id,
    projectId: 'p1',
    parentLocationId,
    name,
    type: 'store',
    externalId: null,
    metadata: {},
    timezone: null,
    address: null,
    status: 'active',
    createdAt: new Date('2026-04-19T00:00:00Z'),
    updatedAt: new Date('2026-04-19T00:00:00Z'),
})

describe('location tree building', () => {
    it('returns an empty array for no locations', () => {
        expect(buildTree([])).toEqual([])
    })

    it('promotes root-level locations when parentLocationId is null', () => {
        const flat = [loc('a', null, 'A'), loc('b', null, 'B')]
        const tree = buildTree(flat)
        expect(tree).toHaveLength(2)
        expect(tree.every(n => n.children.length === 0)).toBe(true)
    })

    it('attaches children to their parent', () => {
        const flat = [
            loc('brand', null, 'QSR Brand'),
            loc('region-east', 'brand', 'East Region'),
            loc('region-west', 'brand', 'West Region'),
            loc('store-1', 'region-east', 'Store 1'),
            loc('store-2', 'region-east', 'Store 2'),
            loc('store-3', 'region-west', 'Store 3'),
        ]
        const tree = buildTree(flat)
        expect(tree).toHaveLength(1)
        expect(tree[0].id).toBe('brand')
        expect(tree[0].children).toHaveLength(2)
        const east = tree[0].children.find(c => c.id === 'region-east')
        expect(east?.children).toHaveLength(2)
        expect(east?.children.map(c => c.id).sort()).toEqual(['store-1', 'store-2'])
    })

    it('promotes a node to root when its declared parent is missing (orphan safety)', () => {
        const flat = [
            loc('a', null, 'A'),
            loc('orphan', 'missing-parent', 'Orphan'),
        ]
        const tree = buildTree(flat)
        expect(tree).toHaveLength(2)
        expect(tree.map(n => n.id).sort()).toEqual(['a', 'orphan'])
    })

    it('supports deep chains without mutation surprises', () => {
        const flat = [
            loc('l0', null, 'L0'),
            loc('l1', 'l0', 'L1'),
            loc('l2', 'l1', 'L2'),
            loc('l3', 'l2', 'L3'),
            loc('l4', 'l3', 'L4'),
        ]
        const tree = buildTree(flat)
        expect(tree).toHaveLength(1)
        let depth = 0
        let cursor: LocationNode | undefined = tree[0]
        while (cursor) {
            depth++
            cursor = cursor.children[0]
        }
        expect(depth).toBe(5)
    })

    it('keeps archived locations in the shape they were passed (archived filtering happens upstream)', () => {
        const archived: Location = { ...loc('stale', null, 'Stale'), status: 'archived' }
        const tree = buildTree([archived])
        expect(tree).toHaveLength(1)
        expect(tree[0].status).toBe('archived')
    })
})
