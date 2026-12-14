import { Static, Type } from '@sinclair/typebox'

import { MemoryScope } from './clawdbot-memory-item'

/**
 * Memory precedence — the rule that decides *which memory wins* when two or
 * more memories about the same fact disagree. This matters most once ingested
 * brains sit alongside locally-learned memory: "the LLM read two brains that
 * contradict and confidently used the wrong one" is the failure that destroys
 * trust in the whole inject loop, so the winner must be deterministic and
 * configurable by a steward (see MANAGE_MEMORY_POLICY).
 *
 * The resolver here is pure and self-contained so it can be unit-tested without
 * the engine or a database, and reused wherever conflicting candidates are
 * collapsed (dedup/supersede, search ranking, context assembly).
 */

/** Origin tier of a memory. The default policy orders these strongest→weakest. */
export enum MemoryProvenanceTier {
    /** Confirmed by a human steward — the most trusted tier. */
    HUMAN_VERIFIED = 'human_verified',
    /** Learned/extracted inside this organization. */
    LOCAL = 'local',
    /** Ingested from a purchased/licensed brain over the Mesh Router. */
    LICENSED_BRAIN = 'licensed_brain',
    /** Seed / base-model brain shipped as a baseline. */
    BASE = 'base',
}

/**
 * A category-level override: "for memories in this category, the given tier
 * wins." Category-level and never per-fact — per-fact rules are unmaintainable.
 * e.g. { category: 'clinical-dosage', winningTier: LICENSED_BRAIN } lets a
 * licensed clinical brain outrank local notes; { category: 'company-policy',
 * winningTier: LOCAL } keeps org truth ahead of any brain.
 */
export const MemoryPrecedenceOverride = Type.Object({
    category: Type.String({ minLength: 1 }),
    winningTier: Type.Enum(MemoryProvenanceTier),
})
export type MemoryPrecedenceOverride = Static<typeof MemoryPrecedenceOverride>

export const MemoryPrecedencePolicy = Type.Object({
    /** Tier ranking, strongest first. Tiers omitted here rank last. */
    defaultOrder: Type.Array(Type.Enum(MemoryProvenanceTier)),
    /** When true, a nearer (more specific) scope breaks ties within a tier. */
    scopeNearestWins: Type.Boolean(),
    /** Category-level exceptions applied before the default order. */
    overrides: Type.Array(MemoryPrecedenceOverride),
})
export type MemoryPrecedencePolicy = Static<typeof MemoryPrecedencePolicy>

/** The out-of-the-box ladder: human-verified > local > licensed-brain > base. */
export const DEFAULT_PRECEDENCE_ORDER: MemoryProvenanceTier[] = [
    MemoryProvenanceTier.HUMAN_VERIFIED,
    MemoryProvenanceTier.LOCAL,
    MemoryProvenanceTier.LICENSED_BRAIN,
    MemoryProvenanceTier.BASE,
]

export const DEFAULT_PRECEDENCE_POLICY: MemoryPrecedencePolicy = {
    defaultOrder: DEFAULT_PRECEDENCE_ORDER,
    scopeNearestWins: true,
    overrides: [],
}

/**
 * Scope nearness, most-specific (nearest) first. A nearer scope is more
 * relevant to the current context, so it wins ties when scopeNearestWins.
 */
const SCOPE_NEARNESS: MemoryScope[] = [
    MemoryScope.SESSION,
    MemoryScope.USER,
    MemoryScope.AGENT,
    MemoryScope.LOCATION,
    MemoryScope.PROJECT,
    MemoryScope.PLATFORM,
]

/** Minimal shape the resolver needs — a projection of a memory item. */
export type PrecedenceCandidate = {
    id: string
    tier: MemoryProvenanceTier
    scope: MemoryScope
    category: string | null
    /** 0..1 retrieval confidence; higher breaks ties last. */
    confidence: number
    /** ISO timestamp; more recent breaks ties after confidence. */
    learnedAt: string
}

export type PrecedenceResult = {
    winner: PrecedenceCandidate
    losers: PrecedenceCandidate[]
    /** Which rule decided the winner, for auditability/UX. */
    reason: 'override' | 'tier' | 'scope' | 'confidence' | 'recency'
}

/**
 * Derive a memory's provenance tier from its stored fields. Human confirmation
 * always wins; brain origin is read off `source` (e.g. `brain:<id>` / `base`)
 * so this stays forward-compatible with brain ingestion tagging that field.
 */
export function deriveProvenanceTier(item: {
    confirmedByUserId?: string | null
    source?: string | null
}): MemoryProvenanceTier {
    if (item.confirmedByUserId) {
        return MemoryProvenanceTier.HUMAN_VERIFIED
    }
    const source = (item.source ?? '').toLowerCase()
    if (source === 'base' || source.startsWith('base:')) {
        return MemoryProvenanceTier.BASE
    }
    if (source.startsWith('brain:') || source.startsWith('licensed_brain')) {
        return MemoryProvenanceTier.LICENSED_BRAIN
    }
    return MemoryProvenanceTier.LOCAL
}

function tierRank(tier: MemoryProvenanceTier, order: MemoryProvenanceTier[]): number {
    const idx = order.indexOf(tier)
    return idx === -1 ? order.length : idx
}

function scopeRank(scope: MemoryScope, enabled: boolean): number {
    if (!enabled) return 0
    const idx = SCOPE_NEARNESS.indexOf(scope)
    return idx === -1 ? SCOPE_NEARNESS.length : idx
}

/**
 * Decide which of two candidates wins, and by which rule. Rules are applied in
 * order — override, then tier, then scope, then confidence, then recency —
 * and the first decisive one names the reason. A full tie falls back to a
 * stable id comparison (reason stays 'tier') so results are deterministic.
 */
function decidePair(
    a: PrecedenceCandidate,
    b: PrecedenceCandidate,
    policy: MemoryPrecedencePolicy,
): { winner: PrecedenceCandidate, reason: PrecedenceResult['reason'] } {
    const overrideFavored = (c: PrecedenceCandidate): boolean => {
        if (!c.category) return false
        const match = policy.overrides.find((o) => o.category === c.category)
        return match ? match.winningTier === c.tier : false
    }

    const aFav = overrideFavored(a)
    const bFav = overrideFavored(b)
    if (aFav !== bFav) {
        return { winner: aFav ? a : b, reason: 'override' }
    }

    const aTier = tierRank(a.tier, policy.defaultOrder)
    const bTier = tierRank(b.tier, policy.defaultOrder)
    if (aTier !== bTier) {
        return { winner: aTier < bTier ? a : b, reason: 'tier' }
    }

    const aScope = scopeRank(a.scope, policy.scopeNearestWins)
    const bScope = scopeRank(b.scope, policy.scopeNearestWins)
    if (aScope !== bScope) {
        return { winner: aScope < bScope ? a : b, reason: 'scope' }
    }

    if (a.confidence !== b.confidence) {
        return { winner: a.confidence > b.confidence ? a : b, reason: 'confidence' }
    }

    const aTime = Date.parse(a.learnedAt) || 0
    const bTime = Date.parse(b.learnedAt) || 0
    if (aTime !== bTime) {
        return { winner: aTime > bTime ? a : b, reason: 'recency' }
    }

    // Fully tied — keep it deterministic.
    return { winner: a.id <= b.id ? a : b, reason: 'tier' }
}

/**
 * Pick the winning memory among a set of conflicting candidates.
 *
 * Order of decision: category override → default tier order → scope nearness
 * (when enabled) → higher confidence → more recent learnedAt → stable id.
 * `reason` reports the rule that separated the winner from its strongest
 * challenger. Throws on an empty candidate list.
 */
export function resolveMemoryPrecedence(
    candidates: PrecedenceCandidate[],
    policy: MemoryPrecedencePolicy = DEFAULT_PRECEDENCE_POLICY,
): PrecedenceResult {
    if (candidates.length === 0) {
        throw new Error('resolveMemoryPrecedence: no candidates')
    }

    const winner = candidates.reduce((best, c) => decidePair(best, c, policy).winner)
    const losers = candidates.filter((c) => c.id !== winner.id)

    // The reason is why the winner beat its strongest challenger.
    let reason: PrecedenceResult['reason'] = 'tier'
    if (losers.length > 0) {
        const challenger = losers.reduce((strongest, c) =>
            decidePair(strongest, c, policy).winner === c ? c : strongest,
        )
        reason = decidePair(winner, challenger, policy).reason
    }

    return { winner, losers, reason }
}
