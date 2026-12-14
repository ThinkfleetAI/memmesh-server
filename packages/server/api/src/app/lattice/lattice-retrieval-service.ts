import {
    ActivepiecesError,
    BehaviorPatternKind,
    BehaviorPatternMetadata,
    ClawdbotContactEvent,
    ClawdbotMemoryItem,
    ErrorCode,
    LatticeContextBundle,
    MemoryItemType,
    MemoryStatus,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { AgentContactEventEntity } from '../chatbot/agent-contact/agent-contact-event-entity'
import { AgentMemoryItemEntity } from '../chatbot/agent-memory/agent-memory-item-entity'
import { MemoryEdgeEntity } from '../chatbot/agent-memory/memory-edge-entity'
import { MemoryEntityEntity } from '../chatbot/agent-memory/memory-entity-entity'
import { repoFactory } from '../core/db/repo-factory'
import { projectService } from '../project/project-service'
import { computeContactBehaviorStats } from './contact-behavior-stats'
import { contextAssemblyDurationSeconds } from './lattice-metrics'

const memoryRepo = repoFactory(AgentMemoryItemEntity)
const eventRepo = repoFactory(AgentContactEventEntity)
const memoryEntityRepo = repoFactory(MemoryEntityEntity)
const memoryEdgeRepo = repoFactory(MemoryEdgeEntity)

const DEFAULT_EVENTS_LIMIT = 50
const DEFAULT_MEMORIES_LIMIT = 20
const DEFAULT_GRAPH_HOPS = 1
const MAX_EVENTS_LIMIT = 200
const MAX_MEMORIES_LIMIT = 100
const MAX_GRAPH_HOPS = 3
const MAX_SUBGRAPH_EDGES = 500
/** Cap for the behavior-stats aggregation window. Enough to capture
 *  cadence for normal customers without scanning unbounded history for
 *  pathologically active accounts. */
const STATS_EVENT_WINDOW = 500

/**
 * Lattice — in-process retrieval service.
 *
 * Mirrors the queries the `super-memory-retrieve` Rust crate
 * implements so the TS api can serve the same context bundle without
 * the Rust pod being reachable. The Rust crate is the production hot
 * path (sub-30ms p99 target); this service is the always-available
 * fallback (and what currently powers the controller until the
 * gRPC client lands in a follow-up PR).
 *
 * The function shapes deliberately mirror the proto messages from
 * `proto/lattice.proto` so the eventual gRPC client can drop in
 * behind the same surface.
 */
/** Cap on the per-page item count requested by callers. Higher than
 *  the typical real-world need (most contacts have <10 patterns); the
 *  cap exists to bound the memory footprint of a malicious caller. */
const MAX_PATTERNS_PAGE = 100
const DEFAULT_PATTERNS_PAGE = 50

export interface ListContactPatternsResponse {
    data: ClawdbotMemoryItem[]
    /** Opaque cursor — pass back as `cursor` to fetch the next page.
     *  Null when the page returned everything. The cursor is the
     *  `lastAccessedAt` ISO timestamp of the final item, used as the
     *  exclusive upper bound on the next query. */
    next: string | null
}

export const latticeRetrievalService = (log: FastifyBaseLogger) => ({

    /**
     * List behavior patterns for a contact. Paginated (cursor-based on
     * `lastAccessedAt`) so callers don't get silent truncation at the
     * old hard 200 cap. Pass the returned `next` value back as
     * `cursor` to fetch the following page; null `next` means the
     * page returned everything.
     */
    async listContactPatterns(params: {
        projectId: string
        contactId: string
        activeOnly?: boolean
        limit?: number
        cursor?: string
    }): Promise<ListContactPatternsResponse> {
        const activeOnly = params.activeOnly ?? true
        const limit = Math.min(Math.max(params.limit ?? DEFAULT_PATTERNS_PAGE, 1), MAX_PATTERNS_PAGE)
        const platformId = await projectService.getPlatformId(params.projectId)
        // PPA-16 scope walk: include platform-scope patterns
        // (projectId IS NULL) alongside this project's patterns. The
        // platformId narrows the result to the correct tenant — without
        // it a NULL projectId would surface OTHER tenants' platform
        // patterns. Same pattern agentMemoryService.search() uses.
        //
        // Today the extractor only creates PROJECT-scoped patterns, so
        // this walk surfaces nothing extra in production. It's
        // forward-looking infrastructure: when Lattice adds platform-
        // default patterns ("every contact gets the generic Friday
        // pattern as a starting point"), this query already handles them.
        const qb = memoryRepo().createQueryBuilder('m')
            .where('m."platformId" = :platformId', { platformId })
            .andWhere('(m."projectId" IS NULL OR m."projectId" = :projectId)', { projectId: params.projectId })
            .andWhere('m."type" = :type', { type: MemoryItemType.BEHAVIOR_PATTERN })
            .andWhere('m."status" = :status', { status: MemoryStatus.CONFIRMED })
        if (activeOnly) {
            qb.andWhere(`m."metadata" @> :match::jsonb`, {
                match: JSON.stringify({ contactId: params.contactId, active: true }),
            })
        }
        else {
            qb.andWhere(`m."metadata" @> :match::jsonb`, {
                match: JSON.stringify({ contactId: params.contactId }),
            })
        }
        if (params.cursor) {
            qb.andWhere('m."lastAccessedAt" < :cursor::timestamptz', { cursor: params.cursor })
        }
        // Fetch limit+1 so we can tell whether there's a next page
        // without a count-query round-trip. The +1 is dropped from
        // the response payload.
        const rows = await qb
            .orderBy('m."lastAccessedAt"', 'DESC')
            .limit(limit + 1)
            .getMany()
        const hasMore = rows.length > limit
        const data = hasMore ? rows.slice(0, limit) : rows
        const next = hasMore && data.length > 0
            ? data[data.length - 1].lastAccessedAt
            : null
        return { data, next }
    },

    /**
     * Fetch a single active BehaviorPattern of a specific kind for a
     * contact. Returns the parsed metadata or null if no active pattern
     * of that kind exists. Used by the campaign send pipeline to drive
     * smart-send-time + channel-preference dispatch decisions without
     * pulling every pattern for the contact.
     */
    async findPatternByKind(params: {
        projectId: string
        contactId: string
        kind: BehaviorPatternKind
        /** Minimum confidence floor; defaults 0.5 (mode-of-population
         *  threshold the Lattice extractors emit at). */
        minConfidence?: number
    }): Promise<BehaviorPatternMetadata | null> {
        const minConfidence = params.minConfidence ?? 0.5
        const page = await this.listContactPatterns({
            projectId: params.projectId,
            contactId: params.contactId,
            activeOnly: true,
            limit: 50,
        })
        // Filter in-process — JSONB containment with a nested enum value
        // would require a more elaborate query and the per-contact page
        // is typically <10 patterns anyway.
        for (const item of page.data) {
            const md = item.metadata as BehaviorPatternMetadata | null
            if (md === null || md === undefined) continue
            if (md.patternKind !== params.kind) continue
            if (md.active !== true) continue
            if ((md.confidence ?? 0) < minConfidence) continue
            return md
        }
        return null
    },

    /**
     * Per-contact context bundle. Fans out the four lookups in
     * parallel + a follow-up subgraph walk on the seed entities.
     * Mirrors the Rust crate's `GetContactContext` rpc shape so the
     * eventual gRPC client cutover is transparent to callers.
     */
    async getContactContext(params: {
        projectId: string
        contactId: string
        eventsLimit?: number
        memoriesLimit?: number
        graphHops?: number
        asOf?: string
    }): Promise<LatticeContextBundle> {
        if (params.asOf !== undefined) {
            const asOfMs = Date.parse(params.asOf)
            if (Number.isNaN(asOfMs)) {
                throw new ActivepiecesError({
                    code: ErrorCode.VALIDATION,
                    params: { message: `asOf "${params.asOf}" is not a valid ISO-8601 timestamp` },
                })
            }
            // asOf in the far future degrades to "now-ish" semantically;
            // we accept it but reject anything > 1 day ahead to surface
            // operator typos. Bi-temporal queries are about reading the
            // past, not predicting the future.
            if (asOfMs > Date.now() + 86_400_000) {
                throw new ActivepiecesError({
                    code: ErrorCode.VALIDATION,
                    params: { message: `asOf "${params.asOf}" is more than a day in the future — likely a typo` },
                })
            }
        }
        const startedAt = Date.now()
        const eventsLimit = Math.min(params.eventsLimit ?? DEFAULT_EVENTS_LIMIT, MAX_EVENTS_LIMIT)
        const memoriesLimit = Math.min(params.memoriesLimit ?? DEFAULT_MEMORIES_LIMIT, MAX_MEMORIES_LIMIT)
        const graphHops = Math.min(Math.max(params.graphHops ?? DEFAULT_GRAPH_HOPS, 1), MAX_GRAPH_HOPS)
        const contactMatch = JSON.stringify({ contactId: params.contactId })

        const [activePatternsPage, recentEvents, recentMemories, seedEntities, statsEvents] = await Promise.all([
            // Context bundle uses the first page only — typical contacts
            // have <10 patterns, MAX_PATTERNS_PAGE=100 is more than enough
            // for the bundle. Operators wanting to enumerate paginate
            // explicitly via GET /contacts/:id/patterns.
            this.listContactPatterns({ projectId: params.projectId, contactId: params.contactId, activeOnly: true }),
            this.recentEvents({ projectId: params.projectId, contactId: params.contactId, limit: eventsLimit }),
            this.recentMemoriesForContact({ projectId: params.projectId, contactId: params.contactId, limit: memoriesLimit }),
            // Seed entities for the graph walk — persons whose
            // metadata.contactId matches. memory_entity uses the same
            // JSONB convention Lattice patterns do.
            memoryEntityRepo().createQueryBuilder('e')
                .where('e."projectId" = :projectId', { projectId: params.projectId })
                .andWhere('(e."validTo" IS NULL OR e."validTo" > now())')
                .andWhere(`e."metadata" @> :match::jsonb`, { match: contactMatch })
                .limit(5)
                .getMany(),
            // Wider event slice for behavior-stats aggregation. Capped at
            // STATS_EVENT_WINDOW to keep the query bounded for active
            // accounts; cadence + LTV are stable beyond the first few
            // hundred events.
            this.recentEvents({ projectId: params.projectId, contactId: params.contactId, limit: STATS_EVENT_WINDOW }),
        ])
        const activePatterns = activePatternsPage.data

        const seedIds = seedEntities.map((e) => e.id)
        const subgraph = seedIds.length === 0
            ? { entities: [], edges: [] }
            : await walkSubgraph({ projectId: params.projectId, seedIds, hops: graphHops })

        // Make sure seed entities are in the bundle even when they
        // have zero outbound edges.
        for (const seed of seedEntities) {
            if (!subgraph.entities.find((e) => (e as { id: string }).id === seed.id)) {
                subgraph.entities.push(seed)
            }
        }

        const assemblyMs = Date.now() - startedAt
        contextAssemblyDurationSeconds.observe(assemblyMs / 1000)
        log.info({
            audit: 'lattice',
            event: 'context.fetched',
            contactId: params.contactId,
            projectId: params.projectId,
            patterns: activePatterns.length,
            events: recentEvents.length,
            memories: recentMemories.length,
            entities: subgraph.entities.length,
            edges: subgraph.edges.length,
            asOf: params.asOf,
            assemblyMs,
            transport: 'ts-in-process',
        }, '[lattice-audit] context.fetched')

        const behaviorStats = computeContactBehaviorStats({
            events: statsEvents,
            patternCount: activePatterns.length,
        })

        return {
            contactId: params.contactId,
            activePatterns: activePatterns.map((p) => ({
                memoryId: p.id,
                ...((p.metadata as BehaviorPatternMetadata | null) ?? {}),
            })) as unknown[],
            recentEvents: recentEvents as unknown[],
            recentMemories: recentMemories as unknown[],
            behaviorStats,
            subgraph,
            assembledAt: new Date().toISOString(),
            asOf: params.asOf,
        }
    },

    async recentEvents(params: {
        projectId: string
        contactId: string
        limit: number
    }): Promise<ClawdbotContactEvent[]> {
        return eventRepo().find({
            where: { projectId: params.projectId, contactId: params.contactId },
            order: { occurredAt: 'DESC' },
            take: params.limit,
        })
    },

    async recentMemoriesForContact(params: {
        projectId: string
        contactId: string
        limit: number
    }): Promise<ClawdbotMemoryItem[]> {
        const platformId = await projectService.getPlatformId(params.projectId)
        // PPA-16 scope walk + two-track contact match:
        //   - chatIdentityId match (existing memory infra's canonical
        //     contact pointer)
        //   - OR metadata.contactId match (Lattice's pattern records)
        // The (projectId IS NULL OR projectId = $project) clause
        // surfaces platform-scope memories about this contact alongside
        // project-scope ones — same convention as
        // agentMemoryService.search().
        return memoryRepo().createQueryBuilder('m')
            .where('m."platformId" = :platformId', { platformId })
            .andWhere('(m."projectId" IS NULL OR m."projectId" = :projectId)', { projectId: params.projectId })
            .andWhere('m."status" = :status', { status: MemoryStatus.CONFIRMED })
            .andWhere(
                '(m."chatIdentityId" = :contactId OR m."metadata" @> :match::jsonb)',
                {
                    contactId: params.contactId,
                    match: JSON.stringify({ contactId: params.contactId }),
                },
            )
            .orderBy('m."lastAccessedAt"', 'DESC')
            .limit(params.limit)
            .getMany()
    },
})

async function walkSubgraph(params: {
    projectId: string
    seedIds: string[]
    hops: number
}): Promise<{ entities: unknown[], edges: unknown[] }> {
    // Iterative BFS — TypeORM doesn't have a clean recursive-CTE API,
    // and the in-process path isn't latency-critical (the Rust crate
    // is). Each hop = one IN query against memory_edge. Bounded by
    // MAX_SUBGRAPH_EDGES total to keep blast radius reasonable.
    const visited = new Set<string>(params.seedIds)
    const edges: Record<string, unknown>[] = []
    let frontier = [...params.seedIds]

    for (let hop = 1; hop <= params.hops && frontier.length > 0; hop += 1) {
        const hopEdges = await memoryEdgeRepo().createQueryBuilder('e')
            .where('e."projectId" = :projectId', { projectId: params.projectId })
            .andWhere('e."subjectId" IN (:...ids)', { ids: frontier })
            .andWhere('(e."validTo" IS NULL OR e."validTo" > now())')
            .limit(MAX_SUBGRAPH_EDGES - edges.length)
            .getMany()

        const nextFrontier: string[] = []
        for (const e of hopEdges) {
            edges.push({ ...e, hop })
            if (e.objectId && !visited.has(e.objectId)) {
                visited.add(e.objectId)
                nextFrontier.push(e.objectId)
            }
        }
        frontier = nextFrontier
        if (edges.length >= MAX_SUBGRAPH_EDGES) break
    }

    const entityIds = [...visited]
    if (entityIds.length === 0) {
        return { entities: [], edges }
    }
    const entities = await memoryEntityRepo().createQueryBuilder('e')
        .where('e."projectId" = :projectId', { projectId: params.projectId })
        .andWhere('e."id" IN (:...ids)', { ids: entityIds })
        .andWhere('(e."validTo" IS NULL OR e."validTo" > now())')
        .getMany()

    return { entities: entities as unknown[], edges }
}
