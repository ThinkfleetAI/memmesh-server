/**
 * Cross-brain federated graph walk — Deliverable 2b ("the super-brain").
 *
 * Builds on the 2a resolver. For a query, we resolve the entities that exist in more
 * than one brain (the ephemeral identity bridges), then walk each brain's OWN graph
 * from that entity and merge the neighbourhoods into ONE view, tagged with which
 * brain each fact came from. The classic payoff: "Kevin" works_at Acme in brain A and
 * lives_in Paris in brain B — a single question answered only because the two brains
 * were linked at query time.
 *
 * Isolation is preserved: each walk is `memoryGraphService.traverseGraph`, which is
 * hard-scoped to one `(platformId, projectId)` tenant and can never cross into another
 * brain's storage. The bridge is an EPHEMERAL overlay computed here — never written
 * back into any brain (that would re-entangle them and break portability).
 *
 * This needs no engine/Rust change: `traverseGraph` (recursive-CTE, bi-temporal,
 * project-cascade) and the 2a resolver already give us every primitive.
 */

import { GraphTraversalEdge } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { memoryGraphService } from '../chatbot/agent-memory/memory-graph-service'

import { resolveCrossBrainEntities, ResolverBrain, CrossBrainEntityRef } from './cross-brain-resolver'

// Keep the walk bounded — a query illuminates a few bridged entities, not the graphs.
const MAX_BRIDGED_ENTITIES = 10
const MAX_EDGES_PER_BRAIN = 25
const DEFAULT_HOPS = 1
const MAX_HOPS = 2

/** One fact reached by walking a bridged entity's neighbourhood in a single brain. */
export type FederatedFact = {
    brainExternalId: string
    predicate: string
    /** The object entity's name, or the literal value when the edge has no target node. */
    object: string
    hop: number
    weight: number
}

/** A real-world entity linked across brains, with its facts merged from each brain. */
export type FederatedEntity = {
    label: string
    type: string
    /** Distinct brains this entity was found in (the bridge span). */
    brains: string[]
    facts: FederatedFact[]
}

function edgeToFact(brainExternalId: string, e: GraphTraversalEdge): FederatedFact | null {
    const object = e.object?.canonicalName ?? e.objectLiteral
    if (!object) return null // object-less edges can't be stated as a fact
    return { brainExternalId, predicate: e.predicate, object, hop: e.hop, weight: e.weight }
}

/** Walk one bridged entity's neighbourhood in every brain it appears in, and merge. */
async function walkBridgedEntity(
    label: string,
    type: string,
    members: CrossBrainEntityRef[],
    hops: number,
    log: FastifyBaseLogger,
): Promise<FederatedEntity> {
    const perMember = await Promise.all(members.map(async (m) => {
        try {
            const edges = await memoryGraphService(log).traverseGraph({
                entityId: m.entityId,
                hops,
                platformId: m.platformId,
                projectId: m.projectId,
                // Per-brain edge isolation: this member IS one entitled brain, so
                // scope the walk to its edges — a buyer never sees another brain's
                // relationships even when both share a backing project.
                brainId: m.brainId,
            })
            return edges
                .slice(0, MAX_EDGES_PER_BRAIN)
                .map((e) => edgeToFact(m.brainExternalId, e))
                .filter((f): f is FederatedFact => f !== null)
        }
        catch (err) {
            log.warn({ err, brainExternalId: m.brainExternalId, entityId: m.entityId }, '[CrossBrainGraph] walk failed — skipping this brain for this entity')
            return [] as FederatedFact[]
        }
    }))

    // De-dupe identical (brain, predicate, object) facts; keep provenance across brains.
    const seen = new Set<string>()
    const facts: FederatedFact[] = []
    for (const f of perMember.flat()) {
        const key = `${f.brainExternalId}|${f.predicate}|${f.object.toLowerCase()}`
        if (seen.has(key)) continue
        seen.add(key)
        facts.push(f)
    }
    facts.sort((a, b) => (a.hop - b.hop) || (b.weight - a.weight))

    return {
        label,
        type,
        brains: [...new Set(members.map((m) => m.brainExternalId))],
        facts,
    }
}

/**
 * Resolve cross-brain entities for the query and return, for each, the union of its
 * neighbourhood facts across the brains it lives in. Only entities that genuinely
 * bridge ≥2 brains appear (that's what the 2a resolver returns).
 */
export async function federatedEntityGraph(params: {
    brains: ResolverBrain[]
    query: string
    hops?: number
    log: FastifyBaseLogger
}): Promise<FederatedEntity[]> {
    const { brains, query, log } = params
    const hops = Math.min(Math.max(params.hops ?? DEFAULT_HOPS, 1), MAX_HOPS)

    const clusters = await resolveCrossBrainEntities({ brains, query, log })
    if (clusters.length === 0) return []

    const bridged = clusters.slice(0, MAX_BRIDGED_ENTITIES)
    const entities = await Promise.all(
        bridged.map((c) => walkBridgedEntity(c.label, c.type, c.members, hops, log)),
    )
    // Only keep bridged entities that actually contributed facts from ≥2 brains — a
    // lone-fact bridge isn't a "combined knowledge" answer.
    return entities.filter((e) => new Set(e.facts.map((f) => f.brainExternalId)).size >= 2)
}

/** Render the federated graph as a compact text block for an MCP tool response. */
export function formatFederatedGraph(entities: FederatedEntity[]): string {
    if (entities.length === 0) {
        return 'No entity bridges ≥2 of your brains for this query. Try a query naming a person, org, or product shared across brains.'
    }
    const blocks = entities.map((e) => {
        const lines = e.facts.map((f) => `  - [${f.brainExternalId}] ${f.predicate} → ${f.object}`)
        return `### ${e.label} (${e.type}) — linked across: ${e.brains.join(', ')}\n${lines.join('\n')}`
    })
    return `## Federated knowledge graph (${entities.length} cross-brain ${entities.length === 1 ? 'entity' : 'entities'})\nEach entity's facts, merged from every brain it appears in (linked at query time):\n\n${blocks.join('\n\n')}`
}
