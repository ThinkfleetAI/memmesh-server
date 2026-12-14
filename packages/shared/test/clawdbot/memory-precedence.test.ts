import {
    DEFAULT_PRECEDENCE_POLICY,
    deriveProvenanceTier,
    MemoryPrecedencePolicy,
    MemoryProvenanceTier,
    MemoryScope,
    PrecedenceCandidate,
    resolveMemoryPrecedence,
} from '../../src'

function candidate(
    over: Partial<PrecedenceCandidate> & Pick<PrecedenceCandidate, 'id' | 'tier'>,
): PrecedenceCandidate {
    return {
        scope: MemoryScope.PROJECT,
        category: null,
        confidence: 0.5,
        learnedAt: '2026-01-01T00:00:00.000Z',
        ...over,
    }
}

describe('deriveProvenanceTier', () => {
    it('human confirmation always wins, even over a brain source', () => {
        expect(
            deriveProvenanceTier({ confirmedByUserId: 'u1', source: 'brain:abc' }),
        ).toBe(MemoryProvenanceTier.HUMAN_VERIFIED)
    })

    it('reads brain / base origin off the source field', () => {
        expect(deriveProvenanceTier({ source: 'brain:abc' })).toBe(
            MemoryProvenanceTier.LICENSED_BRAIN,
        )
        expect(deriveProvenanceTier({ source: 'base' })).toBe(
            MemoryProvenanceTier.BASE,
        )
    })

    it('defaults to LOCAL for extracted/unknown sources', () => {
        expect(deriveProvenanceTier({ source: 'extraction' })).toBe(
            MemoryProvenanceTier.LOCAL,
        )
        expect(deriveProvenanceTier({})).toBe(MemoryProvenanceTier.LOCAL)
    })
})

describe('resolveMemoryPrecedence', () => {
    it('throws on an empty candidate set', () => {
        expect(() => resolveMemoryPrecedence([])).toThrow()
    })

    it('default ladder: human-verified beats local beats brain beats base', () => {
        const { winner, reason } = resolveMemoryPrecedence([
            candidate({ id: 'base', tier: MemoryProvenanceTier.BASE }),
            candidate({ id: 'brain', tier: MemoryProvenanceTier.LICENSED_BRAIN }),
            candidate({ id: 'local', tier: MemoryProvenanceTier.LOCAL }),
            candidate({ id: 'human', tier: MemoryProvenanceTier.HUMAN_VERIFIED }),
        ])
        expect(winner.id).toBe('human')
        expect(reason).toBe('tier')
    })

    it('local beats a licensed brain by default', () => {
        const { winner } = resolveMemoryPrecedence([
            candidate({ id: 'brain', tier: MemoryProvenanceTier.LICENSED_BRAIN }),
            candidate({ id: 'local', tier: MemoryProvenanceTier.LOCAL }),
        ])
        expect(winner.id).toBe('local')
    })

    it('a category override lets a licensed brain outrank local', () => {
        const policy: MemoryPrecedencePolicy = {
            ...DEFAULT_PRECEDENCE_POLICY,
            overrides: [
                {
                    category: 'clinical-dosage',
                    winningTier: MemoryProvenanceTier.LICENSED_BRAIN,
                },
            ],
        }
        const { winner, reason } = resolveMemoryPrecedence(
            [
                candidate({
                    id: 'local',
                    tier: MemoryProvenanceTier.LOCAL,
                    category: 'clinical-dosage',
                }),
                candidate({
                    id: 'brain',
                    tier: MemoryProvenanceTier.LICENSED_BRAIN,
                    category: 'clinical-dosage',
                }),
            ],
            policy,
        )
        expect(winner.id).toBe('brain')
        expect(reason).toBe('override')
    })

    it('an override only applies to its own category', () => {
        const policy: MemoryPrecedencePolicy = {
            ...DEFAULT_PRECEDENCE_POLICY,
            overrides: [
                {
                    category: 'clinical-dosage',
                    winningTier: MemoryProvenanceTier.LICENSED_BRAIN,
                },
            ],
        }
        // Different category → falls back to the default ladder (local wins).
        const { winner } = resolveMemoryPrecedence(
            [
                candidate({
                    id: 'local',
                    tier: MemoryProvenanceTier.LOCAL,
                    category: 'company-policy',
                }),
                candidate({
                    id: 'brain',
                    tier: MemoryProvenanceTier.LICENSED_BRAIN,
                    category: 'company-policy',
                }),
            ],
            policy,
        )
        expect(winner.id).toBe('local')
    })

    it('scope-nearest breaks ties within a tier when enabled', () => {
        const { winner, reason } = resolveMemoryPrecedence([
            candidate({
                id: 'project',
                tier: MemoryProvenanceTier.LOCAL,
                scope: MemoryScope.PROJECT,
            }),
            candidate({
                id: 'user',
                tier: MemoryProvenanceTier.LOCAL,
                scope: MemoryScope.USER,
            }),
        ])
        expect(winner.id).toBe('user')
        expect(reason).toBe('scope')
    })

    it('scopeNearestWins=false ignores scope and falls to confidence', () => {
        const policy: MemoryPrecedencePolicy = {
            ...DEFAULT_PRECEDENCE_POLICY,
            scopeNearestWins: false,
        }
        const { winner, reason } = resolveMemoryPrecedence(
            [
                candidate({
                    id: 'project-strong',
                    tier: MemoryProvenanceTier.LOCAL,
                    scope: MemoryScope.PROJECT,
                    confidence: 0.9,
                }),
                candidate({
                    id: 'user-weak',
                    tier: MemoryProvenanceTier.LOCAL,
                    scope: MemoryScope.USER,
                    confidence: 0.2,
                }),
            ],
            policy,
        )
        expect(winner.id).toBe('project-strong')
        expect(reason).toBe('confidence')
    })

    it('recency breaks a tie when tier, scope and confidence match', () => {
        const { winner, reason } = resolveMemoryPrecedence([
            candidate({
                id: 'old',
                tier: MemoryProvenanceTier.LOCAL,
                learnedAt: '2025-01-01T00:00:00.000Z',
            }),
            candidate({
                id: 'new',
                tier: MemoryProvenanceTier.LOCAL,
                learnedAt: '2026-06-01T00:00:00.000Z',
            }),
        ])
        expect(winner.id).toBe('new')
        expect(reason).toBe('recency')
    })

    it('is deterministic and reports every loser', () => {
        const { winner, losers } = resolveMemoryPrecedence([
            candidate({ id: 'a', tier: MemoryProvenanceTier.LOCAL }),
            candidate({ id: 'b', tier: MemoryProvenanceTier.BASE }),
            candidate({ id: 'c', tier: MemoryProvenanceTier.LICENSED_BRAIN }),
        ])
        expect(winner.id).toBe('a')
        expect(losers.map((l) => l.id).sort()).toEqual(['b', 'c'])
    })
})
