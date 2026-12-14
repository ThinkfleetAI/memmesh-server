/**
 * Cross-brain entity linking — the runtime overlay.
 *
 * Brains are isolated graphs: `memory_entity` / `memory_edge` are hard-scoped to a
 * single `(platformId, projectId)` tenant, and the engine has no cross-tenant entity
 * identity. That isolation is deliberate — it keeps a brain portable and sellable.
 *
 * But when a buyer fans a query out over several brains, the same real-world person
 * ("Kevin Smith", kevin@acme.com) often exists as a SEPARATE entity node in two or
 * more of them. This module reconciles those at QUERY TIME into ephemeral clusters —
 * "this node in brain A IS this node in brain B" — using deterministic keys only
 * (no LLM, no embeddings). The result is an overlay handed back to the caller; it is
 * NEVER written back into any brain's storage (that would re-entangle them).
 *
 * v1 match keys (union-find; two nodes link if SAME type AND any of):
 *   - normalized name/alias overlap (entities are stored post-canonicalization by
 *     the engine, so a case/whitespace-insensitive compare is enough — we do not
 *     reimplement the engine's canonicalize_entity_name here), OR
 *   - a shared hard key: email, or a bare @handle, extracted from name/aliases.
 *
 * Embedding-based fuzzy matching is intentionally out of scope for v1.
 */

import { MemoryEntity, MemoryEntityType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { memoryGraphService } from '../chatbot/agent-memory/memory-graph-service'

/** A brain node participating in the fan-out, minimal shape (avoids importing the
 * mcp/brain service types and the cycle that would create). */
export type ResolverBrain = {
    brain: { id: string, externalId: string }
    tenant: { platformId: string, projectId: string }
}

export type CrossBrainEntityRef = {
    brainId: string
    brainExternalId: string
    // The backing tenant this node lives in — needed to walk its brain's graph.
    platformId: string
    projectId: string
    entityId: string
    canonicalName: string
}

/** One real-world entity that exists in two or more distinct brains. */
export type CrossBrainCluster = {
    label: string
    type: MemoryEntityType
    members: CrossBrainEntityRef[]
}

// Per-tenant candidate cap — a query touches a handful of entities, not the graph.
const MAX_CANDIDATES_PER_TENANT = 60
// Only the strongest few links are worth surfacing to the caller.
const MAX_CLUSTERS = 20
const STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'who', 'what', 'when', 'where', 'why', 'how',
    'about', 'from', 'this', 'that', 'they', 'their', 'them', 'has', 'have',
    'was', 'were', 'are', 'did', 'does', 'not', 'you', 'your', 'his', 'her',
])

/**
 * Match key: lowercase and reduce to alphanumeric tokens joined by single spaces, so
 * "Apple Inc.", "Apple Inc" and "APPLE  INC" all collapse to one key. The engine only
 * canonicalizes PERSON names (never orgs), so real org punctuation variants like
 * "Tesla, Inc." / "NVIDIA CORP" arrive verbatim from extraction and must be normalized
 * here — otherwise a trailing period alone breaks a cross-brain link.
 * (Note: this does NOT expand suffixes, so "Nvidia Corp" ≠ "Nvidia Corporation" — that
 * needs a curated suffix list and is deliberately left as a follow-up to avoid
 * over-merging genuinely distinct entities.)
 */
function norm(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Query → the search tokens we probe each brain's entity index with. */
function queryTokens(query: string): string[] {
    const seen = new Set<string>()
    const out: string[] = []
    for (const raw of query.split(/[^a-zA-Z0-9@._-]+/)) {
        const tok = raw.trim()
        if (tok.length < 3) continue
        const low = tok.toLowerCase()
        if (STOPWORDS.has(low) || seen.has(low)) continue
        seen.add(low)
        out.push(tok)
        if (out.length >= 8) break
    }
    return out
}

/** Deterministic "hard" identity keys pulled from an entity's name + aliases:
 * emails and bare @handles. These match across brains regardless of display form. */
function hardKeys(entity: MemoryEntity): string[] {
    const keys = new Set<string>()
    const haystack = [entity.canonicalName, ...(entity.aliases ?? [])]
    for (const s of haystack) {
        const email = s.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)
        if (email) email.forEach((e) => keys.add(`email:${e.toLowerCase()}`))
        const handle = s.match(/(?:^|\s)@([a-z0-9_]{2,})/gi)
        if (handle) handle.forEach((h) => keys.add(`handle:${h.trim().toLowerCase()}`))
    }
    return [...keys]
}

/** All soft name/alias keys for an entity, normalized. Overlap of any one links two
 * same-type entities. */
function nameKeys(entity: MemoryEntity): string[] {
    return [entity.canonicalName, ...(entity.aliases ?? [])]
        .map(norm)
        .filter((s) => s.length > 0)
}

export type Candidate = {
    entity: MemoryEntity
    tenantKey: string
    platformId: string
    projectId: string
    brainId: string
    brainExternalId: string
}

/** Fetch entities in one tenant that plausibly relate to the query. Unions the
 * per-token searches; dedupes by entity id; caps the total. Never mints. */
async function fetchCandidates(
    source: { tenantKey: string, brain: ResolverBrain['brain'], tenant: ResolverBrain['tenant'] },
    tokens: string[],
    log: FastifyBaseLogger,
): Promise<Candidate[]> {
    const byId = new Map<string, MemoryEntity>()
    for (const token of tokens) {
        if (byId.size >= MAX_CANDIDATES_PER_TENANT) break
        try {
            const rows = await memoryGraphService(log).listEntities({
                platformId: source.tenant.platformId,
                projectId: source.tenant.projectId,
                search: token,
                limit: MAX_CANDIDATES_PER_TENANT,
            })
            for (const e of rows) {
                if (!byId.has(e.id)) byId.set(e.id, e)
            }
        }
        catch (err) {
            // A single brain failing must never sink the whole overlay.
            log.warn({ err, brainId: source.brain.id, token }, '[CrossBrain] entity fetch failed — skipping token')
        }
    }
    return [...byId.values()].map((entity) => ({
        entity,
        tenantKey: source.tenantKey,
        platformId: source.tenant.platformId,
        projectId: source.tenant.projectId,
        brainId: source.brain.id,
        brainExternalId: source.brain.externalId,
    }))
}

/** Minimal union-find over candidate indices. */
class UnionFind {
    private parent: number[]
    constructor(n: number) {
        this.parent = Array.from({ length: n }, (_, i) => i)
    }
    find(x: number): number {
        while (this.parent[x] !== x) {
            this.parent[x] = this.parent[this.parent[x]]
            x = this.parent[x]
        }
        return x
    }
    union(a: number, b: number): void {
        const ra = this.find(a); const rb = this.find(b)
        if (ra !== rb) this.parent[ra] = rb
    }
}

/**
 * Resolve the same-entity-across-brains links for one federated query.
 * Returns only clusters that span TWO OR MORE distinct brain tenants — the actual
 * cross-brain links. Empty when fewer than two distinct tenants are in the fan-out.
 */
export async function resolveCrossBrainEntities(params: {
    brains: ResolverBrain[]
    query: string
    log: FastifyBaseLogger
}): Promise<CrossBrainCluster[]> {
    const { brains, query, log } = params

    // Collapse the fan-out to DISTINCT tenants — a brain can appear more than once
    // (e.g. `self` + an `owned` brain over the same project). Two entities only
    // constitute a cross-brain link if they live in different tenants, so a tenant
    // must never link to itself.
    const sourceByTenant = new Map<string, { tenantKey: string, brain: ResolverBrain['brain'], tenant: ResolverBrain['tenant'] }>()
    for (const b of brains) {
        const tenantKey = `${b.tenant.platformId}:${b.tenant.projectId}`
        if (!sourceByTenant.has(tenantKey)) {
            sourceByTenant.set(tenantKey, { tenantKey, brain: b.brain, tenant: b.tenant })
        }
    }
    if (sourceByTenant.size < 2) return []

    const tokens = queryTokens(query)
    if (tokens.length === 0) return []

    const sources = [...sourceByTenant.values()]
    const perSource = await Promise.all(sources.map((s) => fetchCandidates(s, tokens, log)))
    const candidates = perSource.flat()
    return clusterCandidates(candidates)
}

/**
 * Pure clustering: given candidate entities drawn from ≥2 tenants, union-find them on
 * deterministic keys and return the clusters that actually span two-or-more distinct
 * tenants. No IO — this is where the "same entity across brains" decision lives, and
 * it is unit-tested directly.
 */
export function clusterCandidates(candidates: Candidate[]): CrossBrainCluster[] {
    if (candidates.length === 0) return []

    // Bucket candidates by deterministic key. Only SAME-TYPE entities may share a
    // bucket (never merge a PERSON with an ORG that happens to share a token).
    const buckets = new Map<string, number[]>()
    const addToBucket = (key: string, idx: number): void => {
        const list = buckets.get(key)
        if (list) list.push(idx)
        else buckets.set(key, [idx])
    }
    candidates.forEach((c, idx) => {
        const t = c.entity.type
        for (const k of nameKeys(c.entity)) addToBucket(`${t}|name:${k}`, idx)
        for (const k of hardKeys(c.entity)) addToBucket(`${t}|${k}`, idx)
    })

    const uf = new UnionFind(candidates.length)
    for (const idxs of buckets.values()) {
        for (let i = 1; i < idxs.length; i++) uf.union(idxs[0], idxs[i])
    }

    // Gather clusters, keep only those spanning ≥2 distinct tenants.
    const groups = new Map<number, number[]>()
    candidates.forEach((_, idx) => {
        const root = uf.find(idx)
        const g = groups.get(root)
        if (g) g.push(idx)
        else groups.set(root, [idx])
    })

    const clusters: CrossBrainCluster[] = []
    for (const idxs of groups.values()) {
        const tenants = new Set(idxs.map((i) => candidates[i].tenantKey))
        if (tenants.size < 2) continue

        // One member per (tenant, entity) — never list the same node twice.
        const memberByEntity = new Map<string, CrossBrainEntityRef>()
        for (const i of idxs) {
            const c = candidates[i]
            if (!memberByEntity.has(c.entity.id)) {
                memberByEntity.set(c.entity.id, {
                    brainId: c.brainId,
                    brainExternalId: c.brainExternalId,
                    platformId: c.platformId,
                    projectId: c.projectId,
                    entityId: c.entity.id,
                    canonicalName: c.entity.canonicalName,
                })
            }
        }
        const members = [...memberByEntity.values()]
        // Longest canonical name reads as the most complete label ("Kevin Smith" >
        // "Kevin"); collapse whitespace so a messy surface form can't win on length.
        const label = members
            .map((m) => m.canonicalName.replace(/\s+/g, ' ').trim())
            .reduce((a, b) => (b.length > a.length ? b : a))
        clusters.push({ label, type: candidates[idxs[0]].entity.type, members })
    }

    // Strongest links first (most brains, then most member nodes).
    clusters.sort((a, b) => {
        const byBrains = new Set(b.members.map((m) => m.brainExternalId)).size
            - new Set(a.members.map((m) => m.brainExternalId)).size
        if (byBrains !== 0) return byBrains
        return b.members.length - a.members.length
    })
    return clusters.slice(0, MAX_CLUSTERS)
}

/** Render clusters as a compact text block appended to a federated tool response. */
export function formatCrossBrainLinks(clusters: CrossBrainCluster[]): string {
    if (clusters.length === 0) return ''
    const lines = clusters.map((c) => {
        const brainNames = [...new Set(c.members.map((m) => m.brainExternalId))]
        return `- ${c.label} (${c.type}) — brains: ${brainNames.join(', ')}`
    })
    return `\n\n## Linked across brains (${clusters.length})\nThe same entity resolved in more than one brain (linked at query time):\n${lines.join('\n')}`
}
