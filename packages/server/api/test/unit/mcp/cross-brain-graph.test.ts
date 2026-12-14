import { describe, it, expect } from 'vitest'

import { FederatedEntity, formatFederatedGraph } from '../../../src/app/mcp/cross-brain-graph'

describe('formatFederatedGraph', () => {
    it('returns guidance when nothing bridges two brains', () => {
        expect(formatFederatedGraph([])).toContain('No entity bridges')
    })

    it('renders one block per bridged entity with per-brain fact provenance', () => {
        const entities: FederatedEntity[] = [
            {
                label: 'Kevin Smith',
                type: 'person',
                brains: ['acme', 'beta'],
                facts: [
                    { brainExternalId: 'acme', predicate: 'works_at', object: 'Acme Corp', hop: 1, weight: 1 },
                    { brainExternalId: 'beta', predicate: 'lives_in', object: 'Paris', hop: 1, weight: 1 },
                ],
            },
        ]
        const out = formatFederatedGraph(entities)
        expect(out).toContain('Federated knowledge graph (1 cross-brain entity)')
        expect(out).toContain('Kevin Smith (person) — linked across: acme, beta')
        // Each fact carries the brain it came from — the whole point of the merge.
        expect(out).toContain('[acme] works_at → Acme Corp')
        expect(out).toContain('[beta] lives_in → Paris')
    })

    it('pluralizes the header for multiple entities', () => {
        const mk = (label: string): FederatedEntity => ({
            label, type: 'person', brains: ['a', 'b'],
            facts: [{ brainExternalId: 'a', predicate: 'p', object: 'o', hop: 1, weight: 1 }],
        })
        expect(formatFederatedGraph([mk('X'), mk('Y')])).toContain('(2 cross-brain entities)')
    })
})
