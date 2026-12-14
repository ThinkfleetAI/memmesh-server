/**
 * Pure helpers for the memory-graph service. Kept in their own file with
 * zero external deps so unit tests can import them without dragging in the
 * full server bootstrap (which requires workspace packages that aren't
 * resolvable from inside vitest's module graph).
 */

import { GraphTraversalEdge, MemoryEntity, MemoryEntityType } from '@activepieces/shared'

export interface ExtractedEntity {
    name: string
    type: MemoryEntityType
    aliases?: string[]
}

export interface ExtractedEdge {
    subject: string
    predicate: string
    object: string
    objectIsEntity: boolean
}

export interface ExtractionResult {
    entities: ExtractedEntity[]
    edges: ExtractedEdge[]
}

/**
 * Normalize a predicate string emitted by the extraction LLM to a canonical
 * snake_case form, capped at 64 chars. Stripping non-alphanumerics prevents
 * the LLM from leaking punctuation or unicode into edge predicates.
 */
export function normalizePredicate(p: string): string {
    return p.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '').slice(0, 64)
}

/**
 * Parse the LLM extraction response. Tolerant: the LLM occasionally wraps the
 * JSON in markdown fences or adds a sentence of commentary, so we extract the
 * first balanced `{...}` block and JSON-parse it. Returns null when no valid
 * JSON object is present.
 */
export function parseExtractionResponse(text: string): ExtractionResult | null {
    if (!text || typeof text !== 'string') return null
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) return null
    try {
        const parsed = JSON.parse(match[0])
        if (!parsed || typeof parsed !== 'object') return null
        return {
            entities: Array.isArray(parsed.entities) ? parsed.entities : [],
            edges: Array.isArray(parsed.edges) ? parsed.edges : [],
        }
    }
    catch {
        return null
    }
}

/** True when entity extraction on memory save is enabled at the platform
 *  level. Acts as a master switch — when false, nothing extracts anywhere. */
export function isMemoryExtractionEnabled(): boolean {
    return (process.env.AP_MEMORY_ENTITY_EXTRACTION_ENABLED ?? 'false').toLowerCase() === 'true'
}

// ─── Org hierarchy (WS1: org-unit rollup) ────────────────────────────

/**
 * Reserved predicates that express organizational *membership* — the
 * relationships memory inheritance is allowed to cascade along. Walking a
 * person or org entity outward via ONLY these predicates yields its upward
 * org chain: person → member_of → team → part_of → division → part_of →
 * company. Treated as a closed vocabulary (like the causal predicates in
 * memory-graph-service) so org-cascade visibility is deterministic rather
 * than at the mercy of free-text predicate drift from the extractor.
 *
 *   member_of — a person/org belongs to an org (employee → team, team → div)
 *   part_of   — an org is a sub-unit of a larger org (team → division → company)
 */
export const ORG_HIERARCHY_PREDICATES = ['member_of', 'part_of'] as const

/**
 * `reports_to` is reserved for org-chart queries but DELIBERATELY excluded
 * from {@link ORG_HIERARCHY_PREDICATES}: a reporting line is not a data
 * boundary. Inheriting memory up or down a reporting chain would leak a
 * manager's context to a report (or vice-versa); membership (`member_of` /
 * `part_of`) is the correct axis for "what can this person's agent see".
 */
export const ORG_REPORTING_PREDICATE = 'reports_to' as const

/**
 * Reduce a graph traversal — produced by `memoryGraphService.traverseGraph`
 * seeded on a person/org and filtered to {@link ORG_HIERARCHY_PREDICATES} —
 * to the ordered chain of ORG entities the seed belongs to, closest first.
 *
 * Pure and DB-free so it can be unit-tested without a database. Only ORG-typed
 * objects are kept (a `member_of` edge whose object is, say, a project is
 * ignored), and each org appears once at its nearest hop — if two paths reach
 * the same division, the shorter wins so "closest first" ordering is stable.
 */
export function collectOrgChain(edges: GraphTraversalEdge[]): MemoryEntity[] {
    const inherit = new Set<string>(ORG_HIERARCHY_PREDICATES)
    const nearest = new Map<string, { entity: MemoryEntity, hop: number }>()
    for (const edge of edges) {
        if (!inherit.has(edge.predicate)) continue
        const org = edge.object
        if (!org || org.type !== MemoryEntityType.ORG) continue
        const seen = nearest.get(org.id)
        if (!seen || edge.hop < seen.hop) {
            nearest.set(org.id, { entity: org, hop: edge.hop })
        }
    }
    return [...nearest.values()]
        .sort((a, b) => a.hop - b.hop)
        .map((o) => o.entity)
}
