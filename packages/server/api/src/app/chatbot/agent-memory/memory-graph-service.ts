/**
 * Memory Graph Service.
 *
 * Builds and queries a typed knowledge graph on top of the hierarchical,
 * bi-temporal memory layer. Two surfaces:
 *
 *   1. CRUD + resolve + traverse — synchronous, deterministic. Used by MCP
 *      tools and by callers that already know what entity they want.
 *   2. Extraction pipeline — calls Claude Haiku to extract entities and
 *      relationships from a memory's content, then persists them with a
 *      provenance link back to the source memory item.
 *
 * The extraction pipeline is OFF by default and gated by the env var
 * `AP_MEMORY_ENTITY_EXTRACTION_ENABLED=true`. We don't silently incur LLM
 * costs on every memory save — operators turn it on per environment.
 *
 * Bi-temporal columns use the platform convention `validFrom`/`validTo` —
 * matching the naming on `clawdbot_memory_item` from migration
 * 2460000000000-AddMemoryBitemporalColumns.
 *
 * PATENT NOTE: The combination of (a) typed entity-relationship graph,
 * (b) anchored to a hierarchical organizational scope, (c) bi-temporally
 * versioned, AND (d) carrying provenance back to the source memory is the
 * candidate continuation claim that distinguishes this architecture from
 * flat bi-temporal graphs (Graphiti / Zep). The org-cascade visibility and
 * the audit trail back to "what was said when" are the differentiators.
 */

import {
    apId,
    CreateMemoryEdgeRequest,
    CreateMemoryEntityRequest,
    GraphTraversalEdge,
    MEMORY_EDGE_PROVENANCE_KEY,
    MEMORY_EDGE_RETIREMENT_KEY,
    MEMORY_EDGE_SUPERSEDED_BY_KEY,
    MemoryEdge,
    MemoryEdgeAssertionSource,
    MemoryEdgeProvenance,
    MemoryEdgeRetirementKind,
    MemoryEdgeRevision,
    MemoryEntity,
    MemoryEntityType,
    MemoryScope,
    PlatformUsageMetric,
    ReviseMemoryEdgeRequest,
    TraverseGraphRequest,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { generateText } from 'ai'
import { createHash } from 'node:crypto'
import { repoFactory } from '../../core/db/repo-factory'
import { MemoryFeature } from './billing/memory-entitlements'
import { memoryQuotaService } from './billing/memory-quota.service'
import { databaseConnection } from '../../database/database-connection'
import { memoryClient } from '../../memory-client'
import { MemoryEntityEntity } from './memory-entity-entity'
import { MemoryEdgeEntity } from './memory-edge-entity'
import {
    collectOrgChain,
    ExtractedEdge,
    ExtractedEntity,
    ExtractionResult,
    isMemoryExtractionEnabled as _isMemoryExtractionEnabled,
    normalizePredicate,
    ORG_HIERARCHY_PREDICATES,
    parseExtractionResponse,
} from './memory-graph-helpers'
import { agentLLMProvider } from './local-llm-stubs'

// Re-export pure helpers so callers can keep importing from this service
// while tests target the helpers directly (no engagement-core resolution).
export {
    collectOrgChain,
    ExtractedEdge,
    ExtractedEntity,
    ExtractionResult,
    normalizePredicate,
    ORG_HIERARCHY_PREDICATES,
    ORG_REPORTING_PREDICATE,
    parseExtractionResponse,
} from './memory-graph-helpers'
export const isMemoryExtractionEnabled = _isMemoryExtractionEnabled

const entityRepo = repoFactory(MemoryEntityEntity)
const edgeRepo = repoFactory(MemoryEdgeEntity)

const EXTRACTION_MODEL = 'claude-haiku-4-5-20251001'

/**
 * Count a platform's active (non-retired) subjects — currently-valid rows in
 * `memory_entity`. Every canonical entity is one tracked subject, so this is
 * the cardinality the `memory.subjects` stock-limit gate enforces.
 *
 * Subjects are a PLATFORM-level billing dimension (not per-project), so the
 * count is platform-wide. Backed by `idx_memory_entity_validity`
 * (`platformId, validFrom, validTo`). Called at entity-creation time only —
 * low frequency relative to the ingest hot path — so a live COUNT is fine; a
 * maintained counter is only worth it if entity-create volume ever spikes.
 */
export async function countActiveSubjects(platformId: string): Promise<number> {
    const [row] = await databaseConnection().query(
        `SELECT COUNT(*)::int AS count
         FROM "memory_entity"
         WHERE "platformId" = $1
           AND ("validTo" IS NULL OR "validTo" > now())`,
        [platformId],
    )
    return (row?.count as number | undefined) ?? 0
}

/** Per-project metadata key for the extraction opt-out. Stored on
 *  `project.metadata` so no new schema migration is required.
 *  When `true`, this project does NOT extract even if the env var is on. */
export const PROJECT_META_EXTRACTION_DISABLED = 'memoryExtractionDisabled'

/**
 * Effective extraction state for a given project. Both gates must allow:
 *   - Platform env var must be enabled (master switch, billing/license tier)
 *   - Project must not have explicit opt-out in its metadata
 */
export async function isMemoryExtractionEnabledForProject(
    projectId: string | null,
): Promise<boolean> {
    if (!isMemoryExtractionEnabled()) return false
    if (!projectId) return true   // Platform-scope memories don't have a project
    const rows = await databaseConnection().query(
        `SELECT "metadata" FROM "project" WHERE "id" = $1 LIMIT 1`,
        [projectId],
    )
    const md = rows[0]?.metadata as Record<string, unknown> | null | undefined
    return md?.[PROJECT_META_EXTRACTION_DISABLED] !== true
}

/** Idempotent: writes the opt-out flag onto project.metadata. */
export async function setProjectExtractionDisabled(
    projectId: string,
    disabled: boolean,
): Promise<void> {
    await databaseConnection().query(
        `UPDATE "project"
         SET "metadata" = COALESCE("metadata", '{}'::jsonb) || jsonb_build_object($2::text, $3::boolean),
             "updated"  = now()
         WHERE "id" = $1`,
        [projectId, PROJECT_META_EXTRACTION_DISABLED, disabled],
    )
}

// ─── LLM extraction prompt ───────────────────────────────────────────

const EXTRACTION_PROMPT = `You extract entities and relationships from a single memory snippet for an AI agent's knowledge graph.

OUTPUT FORMAT (strict JSON — no commentary, no markdown fences):
{
  "entities": [
    { "name": "Sarah Chen", "type": "person", "aliases": ["Sarah"] }
  ],
  "edges": [
    { "subject": "Sarah Chen", "predicate": "works_at", "object": "Acme Corp", "objectIsEntity": true },
    { "subject": "Sarah Chen", "predicate": "born_in", "object": "1990", "objectIsEntity": false }
  ]
}

ENTITY TYPES (lowercase): person, org, project, product, location, concept, event, document, other.

RULES:
- Only extract concrete, named entities. Skip generic mentions ("the user", "someone").
- Predicates: lowercase snake_case verbs/relations (works_at, owns, located_in, manages, deadline_is, married_to, etc.).
- objectIsEntity=false for literal values (dates, dollar amounts, version strings, generic descriptors).
- Subject must match an entity name in "entities".
- If object refers to a known entity, it must also be in "entities" and objectIsEntity=true.
- If no entities or relationships are present, return {"entities":[],"edges":[]}.

CAUSAL EDGES (drive the "why" reasoning surface):
- When the memory contains explicit cause / enables / prevents wording, emit
  edges using one of these reserved predicates:
    causes      — A directly produces B
    caused_by   — inverse of causes
    enables     — A makes B possible (weaker than causes)
    prevents    — A blocks B from happening
- Causal edges are weighted higher at retrieval time, so be conservative:
  only emit when the source text states the causal link directly. If A and
  B merely co-occur, emit a non-causal predicate ("related_to", "associated_with").

MEMORY:
"""
{{content}}
"""

JSON:`

/**
 * Default edge weight by predicate. Causal predicates are boosted so
 * graph traversal naturally surfaces "why" chains. Hindsight uses
 * weight + 1.0 in retrieval; we set it at write time so the boost
 * applies to every read path without per-query logic.
 */
const CAUSAL_PREDICATES = new Set(['causes', 'caused_by', 'enables', 'prevents'])
function defaultWeightForPredicate(predicate: string): number {
    return CAUSAL_PREDICATES.has(predicate.toLowerCase()) ? 2.0 : 1.0
}

/**
 * Leading date stamps that belong to the MEMORY, not to the entity.
 *
 * Ingest prefixes a memory's text with its conversation date — "[2023-01-20]
 * Gina said ..." — so the extractor, reading that text, hands us
 * "[2023-01-20] Gina" as an entity name. Each date then resolves to a DIFFERENT
 * canonical entity.
 *
 * Measured on the LOCOMO QA corpus: "John" existed as ~90 separate per-date
 * entities with NO undated node at all; Nate 29, Calvin 30, Joanna 29. A
 * subject that should carry ~90 edges carried one each. That silently defeats
 * every subject-anchored feature — the enumeration arm enumerates one day of a
 * person's life, and "fetch everything about John" cannot work by construction.
 *
 * Matches a bracketed or bare ISO date, optionally followed by a separator, and
 * only at the START — a date inside a name ("Q1 2024 Planning") is meaningful
 * and is left alone.
 */
const LEADING_DATE = /^\s*(?:\[\s*\d{4}-\d{2}-\d{2}[^\]]*\]|\d{4}-\d{2}-\d{2})\s*[-–—:,]?\s*/

/** Zero-width and formatting characters that make two identical names differ. */
const INVISIBLE = /[\u00AD\u200B\u200C\u200D\u2060\uFEFF]/g

/**
 * Normalise a raw extracted name into a canonical entity name.
 *
 * Returns `null` when the input carries no entity at all — punctuation,
 * separators, bare numbers, empty brackets. 22% of the QA entity catalogue was
 * this kind of junk ('_______', '[]', '{', '0', a bare U+200B), each one a row,
 * billable "subject", and a candidate the resolver can match against.
 *
 * Deliberately conservative: strip a leading date, strip invisibles, collapse
 * whitespace, trim wrapping punctuation. It does NOT lowercase, singularise, or
 * fuzzy-merge — those change identity and belong in an explicit consolidation
 * pass with review, not in a silent write-path normaliser.
 */
export function canonicaliseEntityName(raw: string | null | undefined): string | null {
    if (raw == null) return null
    let s = String(raw).replace(INVISIBLE, '')
    s = s.replace(LEADING_DATE, '')
    s = s.replace(/\s+/g, ' ').trim()
    // Trim wrapping punctuation/brackets, but keep internal ones ("Smith & Co.").
    s = s.replace(/^[\s\p{P}\p{S}]+/u, '').replace(/[\s\p{P}\p{S}]+$/u, '').trim()
    if (s.length === 0) return null
    // Must contain at least one letter: a name made only of digits or symbols is
    // an extraction artefact, not a subject.
    if (!/\p{L}/u.test(s)) return null
    return s
}

// ─── Service ─────────────────────────────────────────────────────────

export const memoryGraphService = (log: FastifyBaseLogger) => ({

    /**
     * Look up a canonical entity by name (case-insensitive, alias-aware) within
     * the platform AND project scope. Currently-invalid entities (`validTo`
     * past) are excluded.
     *
     * SCOPE CASCADE: a request from project X sees entities where
     *   projectId IS NULL (platform-shared)  OR  projectId = X (project-local)
     * Other projects' entities are invisible — Sarah Chen in Engineering does
     * NOT auto-merge with Sarah Chen in Sales. Platform-scoped entities (e.g.
     * "OAuth", "tax compliance") cascade down to all projects.
     */
    async resolveEntity(params: {
        platformId: string
        projectId: string | null
        name: string
        type: MemoryEntityType
        scope?: MemoryScope
        chatbotId?: string
        chatIdentityId?: string
        locationId?: string
        createIfMissing?: boolean
    }): Promise<MemoryEntity | null> {
        // Normalise BEFORE the lookup, not just before the insert. Resolving the
        // raw "[2023-01-20] Gina" would miss the existing "Gina" row and create
        // yet another fragment — the normalisation has to happen on the read
        // side for the merge to actually converge.
        const name = canonicaliseEntityName(params.name)
        if (name === null) {
            // No entity in this string (punctuation, bare number, empty
            // brackets). Never create a row for it: junk entities are billable
            // subjects and, worse, they are match candidates for the resolver.
            log.debug({ raw: params.name }, 'entity name has no resolvable content — skipped')
            return null
        }

        const ds = databaseConnection()
        const sqlParams: unknown[] = [params.platformId, params.type, name]
        let projectClause = ''
        if (params.projectId) {
            projectClause = ` AND ("projectId" IS NULL OR "projectId" = $4)`
            sqlParams.push(params.projectId)
        }
        else {
            // Caller has no project context (platform-admin path); only see
            // platform-scoped entities to avoid silently merging across projects.
            projectClause = ` AND "projectId" IS NULL`
        }
        const rows = await ds.query(
            `SELECT * FROM "memory_entity"
             WHERE "platformId" = $1
               AND "type" = $2
               AND ("validTo" IS NULL OR "validTo" > now())
               ${projectClause}
               AND (
                   LOWER("canonicalName") = LOWER($3)
                   OR EXISTS (
                       SELECT 1 FROM unnest("aliases") AS a
                       WHERE LOWER(a) = LOWER($3)
                   )
               )
             ORDER BY "created" ASC
             LIMIT 1`,
            sqlParams,
        )
        if (rows.length > 0) return rows[0] as MemoryEntity
        if (!params.createIfMissing) return null

        return this.createEntity({
            platformId: params.platformId,
            projectId: params.projectId,
            type: params.type,
            canonicalName: name,
            scope: params.scope ?? MemoryScope.PROJECT,
            chatbotId: params.chatbotId,
            chatIdentityId: params.chatIdentityId,
            locationId: params.locationId,
        })
    },

    /**
     * Create a new entity. Use `resolveEntity` first if you might already have
     * one — direct create skips deduplication.
     */
    async createEntity(params: CreateMemoryEntityRequest & {
        platformId: string
        projectId: string | null
    }): Promise<MemoryEntity> {
        // Normalise here as well as in resolveEntity: the admin API and the
        // structural graph builder both call createEntity directly, so a check
        // that only lived in resolveEntity would leave the two paths that write
        // the most entities unguarded.
        const canonicalName = canonicaliseEntityName(params.canonicalName)
        if (canonicalName === null) {
            throw new Error(
                `Entity name has no resolvable content: ${JSON.stringify(params.canonicalName)}`,
            )
        }

        // Subjects stock-limit gate (memory.subjects) — the headline billing
        // ladder. A new canonical entity is a new tracked subject, so we gate
        // at the single creation chokepoint (resolveEntity routes through here
        // too). Throws QUOTA_EXCEEDED/MEMORY_SUBJECTS at the cap; Enterprise /
        // unlimited resolves to a null limit and the assert is a no-op.
        await memoryQuotaService(log).assertWithinLimit({
            platformId: params.platformId,
            feature: MemoryFeature.SUBJECTS,
            metric: PlatformUsageMetric.MEMORY_SUBJECTS,
            current: await countActiveSubjects(params.platformId),
        })

        const id = apId()
        const row = entityRepo().create({
            id,
            platformId: params.platformId,
            projectId: params.projectId,
            locationId: params.locationId ?? null,
            chatbotId: params.chatbotId ?? null,
            chatIdentityId: params.chatIdentityId ?? null,
            scope: params.scope ?? MemoryScope.PROJECT,
            type: params.type,
            canonicalName,
            aliases: params.aliases ?? [],
            description: params.description ?? null,
            metadata: (params.metadata as Record<string, unknown> | undefined) ?? null,
            supersededById: null,
        })
        return await entityRepo().save(row) as unknown as MemoryEntity
    },

    /**
     * Create an edge. Either `objectId` (entity-to-entity) OR `objectLiteral`
     * (entity-to-string-value) must be set — the DB enforces this via CHECK.
     *
     * `provenance` records how the assertion came to be. It is optional only so
     * the extraction writers that predate it keep compiling; anything a human
     * can reach SHOULD pass it, because an unstamped edge is read back as
     * EXTRACTION and a hand-curated fact would lose its trust tier.
     */
    // `validFrom` is omitted from the request half of the intersection and
    // re-declared: the wire schema types it as a string, and intersecting that
    // with `string | Date` yields the uninhabitable `string & Date`, which no
    // caller can satisfy.
    async createEdge(params: Omit<CreateMemoryEdgeRequest, 'validFrom'> & {
        platformId: string
        projectId: string | null
        chatbotId?: string
        chatIdentityId?: string
        locationId?: string
        brainId?: string | null
        /** Bi-temporal start of validity. Defaults to now() when omitted — set
         * it (e.g. to a fiscal period-end) when the fact is dated in the past. */
        validFrom?: string | Date
        provenance?: MemoryEdgeProvenance
    }): Promise<MemoryEdge> {
        if (!params.objectId === !params.objectLiteral) {
            throw new Error('Edge must have exactly one of objectId or objectLiteral')
        }
        const id = apId()
        const row = edgeRepo().create({
            id,
            platformId: params.platformId,
            projectId: params.projectId,
            locationId: params.locationId ?? null,
            chatbotId: params.chatbotId ?? null,
            chatIdentityId: params.chatIdentityId ?? null,
            ...(params.brainId !== undefined ? { brainId: params.brainId } : {}),
            scope: params.scope ?? MemoryScope.PROJECT,
            subjectId: params.subjectId,
            predicate: params.predicate,
            objectId: params.objectId ?? null,
            objectLiteral: params.objectLiteral ?? null,
            weight: params.weight ?? defaultWeightForPredicate(params.predicate),
            sourceMemoryId: params.sourceMemoryId ?? null,
            metadata: withProvenance(
                params.metadata as Record<string, unknown> | undefined,
                params.provenance,
            ),
            ...(params.validFrom ? { validFrom: new Date(params.validFrom) } : {}),
        })
        return await edgeRepo().save(row) as unknown as MemoryEdge
    },

    /**
     * Replace one assertion with another, atomically.
     *
     * This is the "edit a relationship" verb, and it is deliberately not an
     * UPDATE. The old row keeps its identity and its validity window; a new
     * row carries the corrected claim. Two edges, one transaction, and the
     * chain between them is walkable in both directions
     * ({@link getEdgeHistory}).
     *
     * The `kind` decides which time axis moves, and getting this wrong is the
     * classic bi-temporal bug:
     *
     *   CHANGE     — the world moved on. The old edge is bounded at `at`
     *                (`validTo = at`); the new one starts there. A query
     *                as-of any earlier instant still returns the old claim,
     *                because it *was* true then.
     *   CORRECTION — we were wrong. The old edge's valid window collapses to
     *                zero (`validTo = validFrom`) so it is returned by no
     *                as-of query at any instant, and `expiredAt` records when
     *                we stopped believing it. The replacement inherits the
     *                original `validFrom`: it is the same claim, told right.
     */
    async reviseEdge(params: ReviseMemoryEdgeRequest & {
        id: string
        platformId: string
        actorId?: string
        actorType?: string
    }): Promise<{ retired: MemoryEdge, created: MemoryEdge }> {
        const existing = await edgeRepo().findOneByOrFail({ id: params.id })
        if (existing.platformId !== params.platformId) {
            throw new Error('Edge does not belong to this platform')
        }
        const kind = params.kind ?? MemoryEdgeRetirementKind.CHANGE
        const validFrom = new Date(existing.validFrom as unknown as string)
        const now = new Date()
        const at = kind === MemoryEdgeRetirementKind.CORRECTION
            ? validFrom
            : (params.at ? new Date(params.at) : now)

        if (existing.validTo !== null && existing.validTo !== undefined) {
            // Revising an already-retired edge would fork history: the fork
            // point is ambiguous and the chain stops being a chain. Assert a
            // fresh edge instead.
            throw new Error('Edge is already retired — create a new edge instead of revising it')
        }
        if (kind === MemoryEdgeRetirementKind.CHANGE && at.getTime() <= validFrom.getTime()) {
            // A CHANGE at or before the edge's own start would leave the old
            // assertion with an empty or inverted window, silently turning a
            // change into a correction.
            throw new Error(
                'Effective date must be after the edge\'s validFrom — use kind=correction to void an assertion that was never true',
            )
        }

        // Merge: an omitted field is carried forward, so re-labelling a
        // predicate does not quietly reset the weight or the object.
        const retargetedToEntity = params.objectId !== undefined
        const retargetedToLiteral = params.objectLiteral !== undefined
        if (retargetedToEntity && retargetedToLiteral) {
            throw new Error('Provide either objectId or objectLiteral, not both')
        }
        const nextObjectId = retargetedToEntity
            ? params.objectId ?? null
            : retargetedToLiteral ? null : existing.objectId
        const nextObjectLiteral = retargetedToLiteral
            ? params.objectLiteral ?? null
            : retargetedToEntity ? null : existing.objectLiteral
        if (!nextObjectId === !nextObjectLiteral) {
            throw new Error('Edge must have exactly one of objectId or objectLiteral')
        }
        const nextPredicate = params.predicate ?? existing.predicate
        const nextWeight = params.weight ?? existing.weight
        const nextScope = params.scope ?? existing.scope

        const unchanged = nextPredicate === existing.predicate
            && nextObjectId === existing.objectId
            && nextObjectLiteral === existing.objectLiteral
            && nextWeight === existing.weight
            && nextScope === existing.scope
        if (unchanged) {
            // Fragmenting the chain for a no-op would make the history lie
            // about how often somebody touched this fact.
            throw new Error('Revision changes nothing — no fields differ from the current edge')
        }

        const newId = apId()
        const provenance: MemoryEdgeProvenance = {
            source: MemoryEdgeAssertionSource.MANUAL,
            actorId: params.actorId,
            actorType: params.actorType,
            assertedAt: now.toISOString(),
            supersedes: existing.id,
            reason: params.reason,
        }
        const retiredMetadata = {
            ...(existing.metadata ?? {}),
            [MEMORY_EDGE_SUPERSEDED_BY_KEY]: newId,
            [MEMORY_EDGE_RETIREMENT_KEY]: {
                kind,
                actorId: params.actorId,
                reason: params.reason,
                at: now.toISOString(),
            },
        }

        await databaseConnection().transaction(async (manager) => {
            await manager.query(
                `UPDATE "memory_edge"
                 SET "validTo" = $1, "expiredAt" = $2, "metadata" = $3::jsonb, "updated" = now()
                 WHERE "id" = $4`,
                [
                    at.toISOString(),
                    kind === MemoryEdgeRetirementKind.CORRECTION ? now.toISOString() : null,
                    JSON.stringify(retiredMetadata),
                    existing.id,
                ],
            )
            await manager.query(
                `INSERT INTO "memory_edge" (
                    "id", "created", "updated", "platformId", "projectId", "brainId",
                    "locationId", "chatbotId", "chatIdentityId", "scope", "subjectId",
                    "predicate", "objectId", "objectLiteral", "weight", "sourceMemoryId",
                    "metadata", "validFrom", "validTo", "expiredAt"
                 ) VALUES (
                    $1, now(), now(), $2, $3, $4, $5, $6, $7, $8, $9,
                    $10, $11, $12, $13, $14, $15::jsonb, $16, NULL, NULL
                 )`,
                [
                    newId,
                    existing.platformId,
                    existing.projectId,
                    existing.brainId ?? null,
                    existing.locationId,
                    existing.chatbotId,
                    existing.chatIdentityId,
                    nextScope,
                    existing.subjectId,
                    nextPredicate,
                    nextObjectId,
                    nextObjectLiteral,
                    nextWeight,
                    // Carry the source memory forward. The claim is still ABOUT
                    // that memory even though a human now owns the wording, and
                    // dropping it would sever the only link back to the text the
                    // extractor misread.
                    existing.sourceMemoryId,
                    JSON.stringify(withProvenance(undefined, provenance)),
                    at.toISOString(),
                ],
            )
        })

        return {
            retired: (await edgeRepo().findOneByOrFail({ id: existing.id })) as unknown as MemoryEdge,
            created: (await edgeRepo().findOneByOrFail({ id: newId })) as unknown as MemoryEdge,
        }
    },

    /**
     * The full supersession chain an edge belongs to, oldest first.
     *
     * Walks backwards through `provenance.supersedes` and forwards through
     * `supersededByEdgeId`, so asking for any link returns the whole story.
     * Bounded at {@link MAX_REVISION_CHAIN} links — a cycle in the metadata
     * (only reachable via hand-written rows) must not hang the request.
     */
    async getEdgeHistory(params: {
        id: string
        platformId: string
        projectId: string | null
    }): Promise<MemoryEdgeRevision[]> {
        const load = async (id: string): Promise<Record<string, unknown> | null> => {
            const rows = await databaseConnection().query(
                `SELECT e.*, o."canonicalName" AS object_name
                 FROM "memory_edge" e
                 LEFT JOIN "memory_entity" o ON o."id" = e."objectId"
                 WHERE e."id" = $1 AND e."platformId" = $2
                 LIMIT 1`,
                [id, params.platformId],
            )
            const row = rows[0] as Record<string, unknown> | undefined
            if (!row) return null
            // Project cascade: platform-shared rows (projectId NULL) are
            // visible everywhere, project rows only to their own project.
            const rowProject = row.projectId as string | null
            if (rowProject !== null && params.projectId !== null && rowProject !== params.projectId) {
                return null
            }
            return row
        }

        const seed = await load(params.id)
        if (!seed) return []

        const chain: Record<string, unknown>[] = [seed]
        const seen = new Set<string>([params.id])

        // Backwards: what this assertion replaced.
        let cursor = seed
        for (let i = 0; i < MAX_REVISION_CHAIN; i++) {
            const metadata = cursor.metadata as Record<string, unknown> | null
            const provenance = metadata?.[MEMORY_EDGE_PROVENANCE_KEY] as { supersedes?: string } | undefined
            const previousId = provenance?.supersedes
            if (!previousId || seen.has(previousId)) break
            const previous = await load(previousId)
            if (!previous) break
            seen.add(previousId)
            chain.unshift(previous)
            cursor = previous
        }

        // Forwards: what replaced this assertion.
        cursor = seed
        for (let i = 0; i < MAX_REVISION_CHAIN; i++) {
            const metadata = cursor.metadata as Record<string, unknown> | null
            const nextId = metadata?.[MEMORY_EDGE_SUPERSEDED_BY_KEY] as string | undefined
            if (!nextId || seen.has(nextId)) break
            const next = await load(nextId)
            if (!next) break
            seen.add(nextId)
            chain.push(next)
            cursor = next
        }

        return chain.map((row) => rowToRevision(row, params.id))
    },

    /**
     * Distinct predicates in scope with their edge counts.
     *
     * Feeds the editor's predicate control so a human re-labelling an edge
     * picks from the vocabulary already in the graph instead of coining
     * `works_for` next to the 900 existing `works_at` edges. Deliberately NOT
     * `getMemoryFacets`, which filters `sourceMemoryId IS NOT NULL` and so
     * cannot see hand-asserted edges at all.
     */
    async listPredicates(params: {
        platformId: string
        projectId: string | null
        limit?: number
    }): Promise<{ predicate: string, edges: number, entityObjects: number, literalObjects: number }[]> {
        const ds = databaseConnection()
        const limit = Math.min(Math.max(params.limit ?? 200, 1), 1000)
        const sqlParams: unknown[] = [params.platformId]
        let projectClause = ' AND "projectId" IS NULL'
        if (params.projectId) {
            sqlParams.push(params.projectId)
            projectClause = ' AND ("projectId" IS NULL OR "projectId" = $2)'
        }
        const rows = await ds.query(
            `SELECT "predicate",
                    COUNT(*)::int AS edges,
                    COUNT(*) FILTER (WHERE "objectId" IS NOT NULL)::int AS entity_objects,
                    COUNT(*) FILTER (WHERE "objectId" IS NULL)::int AS literal_objects
             FROM "memory_edge"
             WHERE "platformId" = $1 ${projectClause}
               AND ("validTo" IS NULL OR "validTo" > now())
             GROUP BY "predicate"
             ORDER BY edges DESC, "predicate" ASC
             LIMIT ${limit}`,
            sqlParams,
        )
        return (rows as Record<string, unknown>[]).map((r) => ({
            predicate: r.predicate as string,
            edges: r.edges as number,
            entityObjects: r.entity_objects as number,
            literalObjects: r.literal_objects as number,
        }))
    },

    /**
     * True if a currently-valid edge already exists for (subject, predicate) with
     * the given `dedupeKey` in its metadata. Lets deterministic builders (the P1
     * structural KG) be idempotent — re-ingesting the same fact won't create a
     * duplicate edge. Uses the (subjectId, predicate) index.
     */
    async edgeExists(params: {
        platformId: string
        projectId: string | null
        subjectId: string
        predicate: string
        dedupeKey: string
    }): Promise<boolean> {
        const ds = databaseConnection()
        const sqlParams: unknown[] = [params.platformId, params.subjectId, params.predicate, params.dedupeKey]
        let projectClause = ' AND "projectId" IS NULL'
        if (params.projectId) {
            projectClause = ' AND "projectId" = $5'
            sqlParams.push(params.projectId)
        }
        const rows = await ds.query(
            `SELECT 1 FROM "memory_edge"
             WHERE "platformId" = $1 AND "subjectId" = $2 AND "predicate" = $3
               AND ("validTo" IS NULL OR "validTo" > now())
               AND "metadata"->>'dedupeKey' = $4
               ${projectClause}
             LIMIT 1`,
            sqlParams,
        )
        return rows.length > 0
    },

    /**
     * Fetch an entity by ID, scope-checked. Caller must supply the
     * (platformId, projectId) it's authorized for; mismatched entities are
     * returned as null. Platform-scoped entities (`projectId IS NULL`) are
     * visible to any project on the same platform.
     */
    async getEntity(params: {
        id: string
        platformId: string
        projectId: string | null
    }): Promise<MemoryEntity | null> {
        const entity = await entityRepo().findOneBy({ id: params.id })
        if (!entity) return null
        if ((entity as unknown as MemoryEntity).platformId !== params.platformId) return null
        const entityProjectId = (entity as unknown as MemoryEntity).projectId
        if (params.projectId) {
            // Project context: see platform-shared OR own-project entities only.
            if (entityProjectId !== null && entityProjectId !== params.projectId) return null
        }
        else {
            // No project context (platform-admin): only platform-shared visible.
            if (entityProjectId !== null) return null
        }
        return entity as unknown as MemoryEntity
    },

    /**
     * Admin list of entities filtered by type / scope / name search.
     */
    async listEntities(params: {
        platformId: string
        projectId: string | null
        type?: MemoryEntityType
        scope?: MemoryScope
        search?: string
        limit?: number
        offset?: number
        /**
         * Include entities that have been merged away or time-expired.
         *
         * Defaults FALSE. A superseded row is a tombstone: it exists so edges
         * pointing at the old id still resolve, not because it is a fact about
         * the world. Returning them by default made this endpoint actively
         * misleading — a "John" that canonicalisation had correctly merged into
         * one node still listed 89 dated fragments, and reading that output
         * produced a confident, wrong diagnosis that the knowledge graph was
         * fragmented. It cost two separate investigations before anyone checked
         * `supersededById`.
         *
         * Set true only when you are auditing a merge.
         */
        includeRetired?: boolean
    }): Promise<MemoryEntity[]> {
        const ds = databaseConnection()
        const sqlParams: unknown[] = [params.platformId]
        let sql = `SELECT * FROM "memory_entity" WHERE "platformId" = $1`
        // Live rows only: not merged into another entity, and still valid now.
        // Mirrors the filter every other graph read already applies — this
        // endpoint was the outlier.
        if (params.includeRetired !== true) {
            sql += ` AND "supersededById" IS NULL AND ("validTo" IS NULL OR "validTo" > now())`
        }
        let idx = 2
        if (params.projectId) {
            sql += ` AND ("projectId" IS NULL OR "projectId" = $${idx})`
            sqlParams.push(params.projectId)
            idx++
        }
        if (params.type) {
            sql += ` AND "type" = $${idx}`
            sqlParams.push(params.type)
            idx++
        }
        if (params.scope) {
            sql += ` AND "scope" = $${idx}`
            sqlParams.push(params.scope)
            idx++
        }
        if (params.search && params.search.trim().length > 0) {
            sql += ` AND (
                "canonicalName" ILIKE $${idx}
                OR EXISTS (SELECT 1 FROM unnest("aliases") a WHERE a ILIKE $${idx})
            )`
            sqlParams.push(`%${params.search}%`)
            idx++
        }
        sql += ` ORDER BY "canonicalName" ASC LIMIT $${idx} OFFSET $${idx + 1}`
        sqlParams.push(params.limit ?? 50, params.offset ?? 0)
        const rows = await ds.query(sql, sqlParams)
        return rows as MemoryEntity[]
    },

    /**
     * Bulk-load every currently-valid entity-to-entity edge for the caller's
     * scope. Powers the admin "Knowledge Graph" canvas, which renders the
     * whole graph at once rather than expanding outward from a seed.
     *
     * Object-literal edges are excluded unless `includeLiterals` is set — they
     * have no target node and can't be drawn on a node-link canvas. That
     * exclusion is why the canvas has always shown a minority of the graph: on
     * the QA corpus 86.1% of edges (520,433 of 604,442) have a literal object.
     * The relationship editor opts in; the canvas does not, because it draws
     * nodes and a literal has none. Subject and object entities are joined and
     * filtered with the same bi-temporal + project-cascade predicates as
     * `traverseGraph`. Returns `GraphTraversalEdge[]` with `hop: 0` so the
     * frontend can share the same render path as the seeded traversal.
     *
     * The `limit` is a hard cap to keep the response bounded for very large
     * graphs; the caller is expected to inspect `getGraphStats` and either
     * raise the cap or fall back to seeded traversal past it.
     */
    async listAllEdges(params: {
        platformId: string
        projectId: string | null
        asOf?: string
        limit?: number
        /** See {@link TraverseGraphRequest.includeLiterals}. Defaults false. */
        includeLiterals?: boolean
        /** Restrict to these predicates. The editor uses it to cut past the
         * annotation predicates that dominate the literal population. */
        predicates?: string[]
    }): Promise<GraphTraversalEdge[]> {
        const ds = databaseConnection()
        const limit = Math.min(Math.max(params.limit ?? 2000, 1), 10000)
        const asOf = params.asOf ? new Date(params.asOf) : new Date()

        const sqlParams: unknown[] = [params.platformId, asOf, limit]
        let edgeProjectClause = ''
        let entityProjectClause: (alias: string) => string = () => ''
        if (params.projectId) {
            sqlParams.push(params.projectId)
            const idx = sqlParams.length
            edgeProjectClause = ` AND (edge."projectId" IS NULL OR edge."projectId" = $${idx})`
            entityProjectClause = (alias) =>
                ` AND (${alias}."projectId" IS NULL OR ${alias}."projectId" = $${idx})`
        }
        else {
            edgeProjectClause = ` AND edge."projectId" IS NULL`
            entityProjectClause = (alias) => ` AND ${alias}."projectId" IS NULL`
        }

        // Literal-object edges have no `o` row to join, so including them means
        // an outer join plus guarding every object-side predicate. Kept as one
        // pair of switches so the entity-only query stays byte-identical to
        // what every existing caller has been running.
        const objectJoin = params.includeLiterals ? 'LEFT JOIN' : 'JOIN'
        const objectFilter = params.includeLiterals
            ? `AND (
                   edge."objectId" IS NULL
                   OR (
                       o."validFrom" <= $2 AND (o."validTo" IS NULL OR o."validTo" > $2)
                       ${entityProjectClause('o')}
                   )
               )`
            : `AND edge."objectId" IS NOT NULL
               AND o."validFrom" <= $2 AND (o."validTo" IS NULL OR o."validTo" > $2)
               ${entityProjectClause('o')}`

        let predicateClause = ''
        if (params.predicates && params.predicates.length > 0) {
            sqlParams.push(params.predicates)
            predicateClause = ` AND edge."predicate" = ANY($${sqlParams.length})`
        }

        const rows = await ds.query(
            `
            SELECT
                edge.id AS edge_id,
                0 AS hop,
                edge."predicate" AS predicate,
                edge."objectLiteral" AS object_literal,
                edge."weight" AS weight,
                edge."validFrom" AS valid_from,
                edge."validTo" AS valid_to,
                edge."expiredAt" AS expired_at,
                edge."metadata" AS edge_metadata,
                edge."sourceMemoryId" AS source_memory_id,
                s.id AS s_id, s."platformId" AS s_platform, s."projectId" AS s_project,
                s."locationId" AS s_location,
                s."chatbotId" AS s_chatbot, s."chatIdentityId" AS s_identity,
                s."scope" AS s_scope, s."type" AS s_type,
                s."canonicalName" AS s_name, s."aliases" AS s_aliases,
                s."description" AS s_description, s."metadata" AS s_metadata,
                s."validFrom" AS s_valid_from, s."validTo" AS s_valid_to,
                s."created" AS s_created, s."updated" AS s_updated,
                s."supersededById" AS s_superseded,
                o.id AS o_id, o."platformId" AS o_platform, o."projectId" AS o_project,
                o."locationId" AS o_location,
                o."chatbotId" AS o_chatbot, o."chatIdentityId" AS o_identity,
                o."scope" AS o_scope, o."type" AS o_type,
                o."canonicalName" AS o_name, o."aliases" AS o_aliases,
                o."description" AS o_description, o."metadata" AS o_metadata,
                o."validFrom" AS o_valid_from, o."validTo" AS o_valid_to,
                o."created" AS o_created, o."updated" AS o_updated,
                o."supersededById" AS o_superseded
            FROM "memory_edge" edge
            JOIN "memory_entity" s ON s."id" = edge."subjectId"
            ${objectJoin} "memory_entity" o ON o."id" = edge."objectId"
            WHERE edge."platformId" = $1
              AND edge."validFrom" <= $2
              AND (edge."validTo" IS NULL OR edge."validTo" > $2)
              AND s."validFrom" <= $2 AND (s."validTo" IS NULL OR s."validTo" > $2)
              ${objectFilter}
              ${edgeProjectClause}
              ${entityProjectClause('s')}
              ${predicateClause}
            ORDER BY edge."created" ASC
            LIMIT $3
            `,
            sqlParams,
        )

        return rows.map((r: Record<string, unknown>): GraphTraversalEdge => ({
            id: r.edge_id as string,
            subject: rowToEntity(r, 's_'),
            predicate: r.predicate as string,
            object: r.o_id ? rowToEntity(r, 'o_') : null,
            objectLiteral: (r.object_literal as string | null) ?? null,
            weight: r.weight as number,
            validFrom: toIso(r.valid_from),
            validTo: toIsoNullable(r.valid_to),
            expiredAt: toIsoNullable(r.expired_at),
            metadata: r.edge_metadata ?? null,
            sourceMemoryId: (r.source_memory_id as string | null) ?? null,
            hop: 0,
        }))
    },

    /**
     * Walk outward from a seed entity up to `hops` edges away. Returns each
     * edge encountered along with the hop number (1-indexed from the seed).
     * Applies the bi-temporal `asOf` predicate to both edges *and* the
     * entities they connect.
     *
     * SCOPE CASCADE: edges and entities are filtered by `(platformId, projectId)`
     * with the standard cascade — platform-shared (`projectId IS NULL`) visible
     * to all projects, project-scoped rows only to that project. A traversal
     * initiated by project X CANNOT reach edges or entities belonging to
     * project Y on the same platform.
     *
     * Uses a recursive CTE so traversal happens in the database in one round
     * trip rather than N round trips per hop.
     */
    async traverseGraph(params: TraverseGraphRequest & {
        platformId: string
        projectId: string | null
        // When set, the walk only traverses THIS brain's edges (per-brain
        // isolation for marketplace consumers). Edges are cleanly per-brain;
        // entities dedup across brains, so entity filtering stays project-scoped.
        brainId?: string
    }): Promise<GraphTraversalEdge[]> {
        const ds = databaseConnection()
        const hops = Math.min(Math.max(params.hops ?? 1, 1), 3)
        const asOf = params.asOf ? new Date(params.asOf) : new Date()

        const sqlParams: unknown[] = [params.entityId, hops, params.platformId, asOf]
        // Edge + entity project cascade. Each side's projectId must be NULL
        // (platform-shared) or equal to the caller's project. Built once and
        // reused for the edge filter in the recursive CTE *and* for the joined
        // subject/object entity filter below.
        // Alias-parameterised so the same predicates can be applied to the
        // recursive walk's edge (`e`) and to the terminal-literal branch's
        // edge (`lit`) without the two drifting apart — a drift here would be
        // a scope leak, not a cosmetic bug.
        let edgeProjectClause = (alias: string) => ''
        let entityProjectClause = (alias: string) => ''
        if (params.projectId) {
            sqlParams.push(params.projectId)
            const idx = sqlParams.length
            edgeProjectClause = (alias) =>
                ` AND (${alias}."projectId" IS NULL OR ${alias}."projectId" = $${idx})`
            entityProjectClause = (alias) =>
                ` AND (${alias}."projectId" IS NULL OR ${alias}."projectId" = $${idx})`
        }
        else {
            // Platform-admin context: only platform-shared entities/edges.
            edgeProjectClause = (alias) => ` AND ${alias}."projectId" IS NULL`
            entityProjectClause = (alias) => ` AND ${alias}."projectId" IS NULL`
        }
        // Brain edge-isolation (marketplace consumers). Additive on the edge
        // filter only; a consumer walk passes its entitled brainId so it never
        // traverses another brain's relationships in the same project. Untagged
        // legacy edges are simply not returned to a brain-scoped consumer (less
        // recall until re-extraction — never a leak). Owner walks omit brainId.
        let edgeBrainClause = (alias: string) => ''
        if (params.brainId) {
            sqlParams.push(params.brainId)
            const idx = sqlParams.length
            edgeBrainClause = (alias) => ` AND ${alias}."brainId" = $${idx}`
        }
        let predicateClause = (alias: string) => ''
        if (params.predicates && params.predicates.length > 0) {
            sqlParams.push(params.predicates)
            const idx = sqlParams.length
            predicateClause = (alias) => ` AND ${alias}."predicate" = ANY($${idx})`
        }

        // Terminal literal-object edges.
        //
        // The recursive CTE can only record an edge it walked THROUGH, and a
        // literal object is a dead end — there is no `objectId` to become the
        // next `current_id`. So a literal edge has never been returned by this
        // method at all, and the outer query's `edge."objectId" IS NULL` branch
        // has been unreachable since it was written. That is why the entity
        // detail panel renders `objectLiteral` in code it can never execute,
        // and why 86.1% of the QA graph is invisible to every caller here.
        //
        // The fix keeps the walk entity-only (correct — you cannot traverse a
        // literal) and adds a second, non-recursive source: every literal edge
        // hanging off a node the walk reached, emitted at that node's hop + 1
        // and never extending the frontier. Opt-in via `includeLiterals` so no
        // existing caller's result set moves.
        const literalBranch = params.includeLiterals
            ? `
                UNION ALL
                SELECT n.hop + 1 AS hop, lit."id" AS edge_id
                FROM (SELECT DISTINCT hop, current_id FROM walk) n
                JOIN "memory_edge" lit ON lit."subjectId" = n.current_id
                WHERE n.hop < $2
                  AND lit."platformId" = $3
                  AND lit."objectId" IS NULL
                  AND lit."validFrom" <= $4
                  AND (lit."validTo" IS NULL OR lit."validTo" > $4)
                  ${edgeProjectClause('lit')}
                  ${edgeBrainClause('lit')}
                  ${predicateClause('lit')}
            `
            : ''

        const rows = await ds.query(
            `
            WITH RECURSIVE walk(hop, current_id, via_edge_id) AS (
                SELECT 0, $1::varchar, NULL::varchar
                UNION ALL
                SELECT walk.hop + 1, e."objectId", e."id"
                FROM walk
                JOIN "memory_edge" e ON e."subjectId" = walk.current_id
                WHERE walk.hop < $2
                  AND e."platformId" = $3
                  AND e."validFrom" <= $4
                  AND (e."validTo" IS NULL OR e."validTo" > $4)
                  AND e."objectId" IS NOT NULL
                  ${edgeProjectClause('e')}
                  ${edgeBrainClause('e')}
                  ${predicateClause('e')}
            ),
            hits(hop, edge_id) AS (
                SELECT walk.hop, walk.via_edge_id
                FROM walk
                WHERE walk.via_edge_id IS NOT NULL
                ${literalBranch}
            )
            SELECT
                edge.id AS edge_id,
                hits.hop AS hop,
                edge."predicate" AS predicate,
                edge."objectLiteral" AS object_literal,
                edge."weight" AS weight,
                edge."validFrom" AS valid_from,
                edge."validTo" AS valid_to,
                edge."expiredAt" AS expired_at,
                edge."metadata" AS edge_metadata,
                edge."sourceMemoryId" AS source_memory_id,
                -- subject entity columns
                s.id AS s_id, s."platformId" AS s_platform, s."projectId" AS s_project,
                s."locationId" AS s_location,
                s."chatbotId" AS s_chatbot, s."chatIdentityId" AS s_identity,
                s."scope" AS s_scope, s."type" AS s_type,
                s."canonicalName" AS s_name, s."aliases" AS s_aliases,
                s."description" AS s_description, s."metadata" AS s_metadata,
                s."validFrom" AS s_valid_from, s."validTo" AS s_valid_to,
                s."created" AS s_created, s."updated" AS s_updated,
                s."supersededById" AS s_superseded,
                -- object entity columns (may be null when objectLiteral is set)
                o.id AS o_id, o."platformId" AS o_platform, o."projectId" AS o_project,
                o."locationId" AS o_location,
                o."chatbotId" AS o_chatbot, o."chatIdentityId" AS o_identity,
                o."scope" AS o_scope, o."type" AS o_type,
                o."canonicalName" AS o_name, o."aliases" AS o_aliases,
                o."description" AS o_description, o."metadata" AS o_metadata,
                o."validFrom" AS o_valid_from, o."validTo" AS o_valid_to,
                o."created" AS o_created, o."updated" AS o_updated,
                o."supersededById" AS o_superseded
            FROM hits
            JOIN "memory_edge" edge ON edge."id" = hits.edge_id
            JOIN "memory_entity" s ON s."id" = edge."subjectId"
            LEFT JOIN "memory_entity" o ON o."id" = edge."objectId"
            WHERE s."validFrom" <= $4 AND (s."validTo" IS NULL OR s."validTo" > $4)
              ${entityProjectClause('s')}
              AND (
                  edge."objectId" IS NULL
                  OR (
                      o."validFrom" <= $4
                      AND (o."validTo" IS NULL OR o."validTo" > $4)
                      ${entityProjectClause('o')}
                  )
              )
            ORDER BY hits.hop, edge."created"
            `,
            sqlParams,
        )

        return rows.map((r: Record<string, unknown>): GraphTraversalEdge => ({
            id: r.edge_id as string,
            subject: rowToEntity(r, 's_'),
            predicate: r.predicate as string,
            object: r.o_id ? rowToEntity(r, 'o_') : null,
            objectLiteral: (r.object_literal as string | null) ?? null,
            weight: r.weight as number,
            validFrom: toIso(r.valid_from),
            validTo: toIsoNullable(r.valid_to),
            expiredAt: toIsoNullable(r.expired_at),
            metadata: r.edge_metadata ?? null,
            sourceMemoryId: (r.source_memory_id as string | null) ?? null,
            hop: r.hop as number,
        }))
    },

    /**
     * Resolve the upward ORG chain a person/org entity belongs to, closest
     * first (team → division → company). This is the spine of org-unit
     * memory inheritance (WS1): a memory attributed to any org in this chain
     * is inheritable by the seed entity, distinct from project-scope cascade.
     *
     * Walks ONLY the membership predicates (`member_of` / `part_of`) — NOT
     * `reports_to`, because a reporting line is not a data boundary. Inherits
     * the bi-temporal `asOf` filter and the (platformId, projectId) scope
     * cascade from `traverseGraph`, so a traversal can never reach another
     * project's org graph. Pure reduction of the traversal lives in
     * `collectOrgChain` (unit-tested without a DB).
     */
    async resolveOrgContext(params: {
        platformId: string
        projectId: string | null
        entityId: string
        maxHops?: number
        asOf?: string
    }): Promise<{ orgChain: MemoryEntity[], orgIds: string[] }> {
        const edges = await this.traverseGraph({
            entityId: params.entityId,
            hops: Math.min(Math.max(params.maxHops ?? 3, 1), 3),
            predicates: [...ORG_HIERARCHY_PREDICATES],
            asOf: params.asOf,
            platformId: params.platformId,
            projectId: params.projectId,
        })
        const orgChain = collectOrgChain(edges)
        return { orgChain, orgIds: orgChain.map((o) => o.id) }
    },

    /**
     * Run extraction across existing memories that don't yet have any edges
     * sourced from them. Scope-aware: only processes memories belonging to
     * `(platformId, projectId)`, with cascade to platform-shared memories
     * when the caller is project-scoped. Use `dryRun: true` to preview the
     * memories that would be processed without spending LLM tokens.
     *
     * Batched at the caller's `limit` (default 50) so each call stays well
     * inside HTTP LB timeouts at ~1.5s/memory. Callers loop until
     * `found === 0` or the cost budget is hit.
     *
     * SCOPE: matches the cascade `(projectId IS NULL OR projectId = $X)` —
     * memories owned by a project AND platform-shared memories from the same
     * platform are both eligible. Other projects' memories are invisible.
     */
    async backfillExtraction(params: {
        platformId: string
        projectId: string | null
        limit?: number
        dryRun?: boolean
        reset?: boolean
    }): Promise<{
        found: number
        processed: number
        succeeded: number
        skipped: number
        failed: number
        entitiesCreated: number
        edgesCreated: number
        inputTokens: number
        outputTokens: number
        sampleMemoryIds: string[]
        remaining: number
    }> {
        const limit = Math.min(Math.max(params.limit ?? 50, 1), 200)
        const ds = databaseConnection()

        // `reset` re-opens rows that were already extracted.
        //
        // The work-list predicate below is "never extracted OR content changed".
        // That is correct for catching up, and silently wrong when the EXTRACTOR
        // changed but the content did not — the backfill reports success and
        // re-derives nothing. That is precisely the state after a frame/schema
        // change, and it is how a KG rebuild can appear to run while producing
        // zero new edges.
        //
        // Clearing the hash destroys nothing: no memory is touched, no edge is
        // deleted, and extraction upserts by deterministic edge id, so a re-run
        // refreshes rather than duplicates. Scoped to the SAME platform/project
        // the backfill will then process — never global.
        if (params.reset === true) {
            const resetParams: unknown[] = [params.platformId]
            let resetProject = ''
            if (params.projectId !== null) {
                resetParams.push(params.projectId)
                resetProject = ` AND ("projectId" IS NULL OR "projectId" = $2)`
            }
            else {
                resetProject = ` AND "projectId" IS NULL`
            }
            const cleared = await ds.query(
                `UPDATE "clawdbot_memory_item"
                    SET "extractionContentHash" = NULL
                  WHERE "platformId" = $1${resetProject}
                    AND "extractionContentHash" IS NOT NULL`,
                resetParams,
            )
            log.info({ cleared, projectId: params.projectId },
                'extraction backfill: cleared extraction hashes, all rows re-queued')
        }

        const sqlParams: unknown[] = [params.platformId]
        let projectClause = ''
        if (params.projectId) {
            projectClause = ` AND ("projectId" IS NULL OR "projectId" = $2)`
            sqlParams.push(params.projectId)
        }
        else {
            projectClause = ` AND "projectId" IS NULL`
        }

        // "Needs extraction" predicate: row was never extracted (hash
        // is NULL) OR content has changed since last extraction (stored
        // hash != current md5). Replaces the older "no edges yet"
        // predicate which couldn't distinguish "no extraction" from
        // "extracted but produced zero entities" — see migration
        // 3520000000000-AddMemoryExtractionTracking.
        const needsExtraction = `(
            m."extractionContentHash" IS NULL
            OR m."extractionContentHash" != md5(m."content")
        )`
        const sql = `
            SELECT m."id", m."content", m."platformId", m."projectId",
                   m."chatbotId", m."chatIdentityId", m."locationId", m."scope"
            FROM "clawdbot_memory_item" m
            WHERE m."platformId" = $1
              ${projectClause}
              AND length(m."content") >= 8
              AND ${needsExtraction}
            ORDER BY m."created" ASC
            LIMIT ${limit}
        `
        const rows = await ds.query(sql, sqlParams)

        // Count of total remaining for the caller's UI ("X more to process").
        const [{ total: foundTotal }] = await ds.query(
            `SELECT COUNT(*)::int AS total
             FROM "clawdbot_memory_item" m
             WHERE m."platformId" = $1
               ${projectClause}
               AND length(m."content") >= 8
               AND ${needsExtraction}`,
            sqlParams,
        )

        if (params.dryRun) {
            return {
                found: foundTotal,
                processed: 0,
                succeeded: 0,
                skipped: 0,
                failed: 0,
                entitiesCreated: 0,
                edgesCreated: 0,
                inputTokens: 0,
                outputTokens: 0,
                sampleMemoryIds: rows.slice(0, 10).map((r: { id: string }) => r.id),
                remaining: foundTotal,
            }
        }

        let succeeded = 0
        let skipped = 0
        let failed = 0
        let entitiesCreated = 0
        let edgesCreated = 0
        let inputTokens = 0
        let outputTokens = 0

        for (const m of rows) {
            try {
                const result = await this.extractFromMemory({
                    memoryId: m.id,
                    content: m.content,
                    platformId: m.platformId,
                    projectId: m.projectId,
                    chatbotId: m.chatbotId ?? undefined,
                    chatIdentityId: m.chatIdentityId ?? undefined,
                    locationId: m.locationId ?? undefined,
                    scope: m.scope,
                })
                if (result.skipped) skipped++
                else {
                    succeeded++
                    entitiesCreated += result.entitiesCreated
                    edgesCreated += result.edgesCreated
                }
            }
            catch (err) {
                log.warn({ err, memoryId: m.id }, 'Backfill extraction failed for memory')
                failed++
            }
        }

        return {
            found: foundTotal,
            processed: rows.length,
            succeeded,
            skipped,
            failed,
            entitiesCreated,
            edgesCreated,
            inputTokens,
            outputTokens,
            sampleMemoryIds: rows.slice(0, 10).map((r: { id: string }) => r.id),
            remaining: Math.max(0, foundTotal - rows.length),
        }
    },

    /**
     * Knowledge-graph statistics for the admin dashboard. Single SQL pass per
     * metric, all indexed.
     */
    async getGraphStats(params: {
        platformId: string
        projectId: string | null
    }): Promise<{
        entityCount: number
        edgeCount: number
        memoriesWithEdges: number
        retiredEntities: number
        retiredEdges: number
        entitiesByType: Record<string, number>
        /**
         * Live edges whose object is another entity — the traversable graph.
         */
        entityObjectEdges: number
        /**
         * Live edges whose object is a literal value.
         *
         * Surfaced because it is the single most misleading number in this
         * product: the canvas and every graph walk filter `objectId IS NOT
         * NULL`, so an operator looking at the canvas is looking at
         * `entityObjectEdges`, while `edgeCount` counts both. On QA that gap is
         * 86.1% of the graph. Showing the split beside the total is the
         * difference between "the graph is small" and "most of it is not drawn".
         */
        literalObjectEdges: number
        /** Live edges a human hand-asserted — the top of the trust ladder. */
        manualEdges: number
    }> {
        const ds = databaseConnection()
        const scopeFilter = params.projectId
            ? `AND ("projectId" IS NULL OR "projectId" = $2)`
            : ''
        const sqlParams = params.projectId
            ? [params.platformId, params.projectId]
            : [params.platformId]

        const [entityRow] = await ds.query(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE "validTo" IS NOT NULL AND "validTo" <= now())::int AS retired
             FROM "memory_entity"
             WHERE "platformId" = $1 ${scopeFilter}`,
            sqlParams,
        )
        const live = `("validTo" IS NULL OR "validTo" > now())`
        const [edgeRow] = await ds.query(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE "validTo" IS NOT NULL AND "validTo" <= now())::int AS retired,
                    COUNT(DISTINCT "sourceMemoryId") FILTER (WHERE "sourceMemoryId" IS NOT NULL)::int AS memories_with_edges,
                    COUNT(*) FILTER (WHERE ${live} AND "objectId" IS NOT NULL)::int AS entity_object_edges,
                    COUNT(*) FILTER (WHERE ${live} AND "objectId" IS NULL)::int AS literal_object_edges,
                    COUNT(*) FILTER (
                        WHERE ${live}
                          AND "metadata"->'${MEMORY_EDGE_PROVENANCE_KEY}'->>'source' = '${MemoryEdgeAssertionSource.MANUAL}'
                    )::int AS manual_edges
             FROM "memory_edge"
             WHERE "platformId" = $1 ${scopeFilter}`,
            sqlParams,
        )
        const typeRows = await ds.query(
            `SELECT "type", COUNT(*)::int AS count
             FROM "memory_entity"
             WHERE "platformId" = $1 ${scopeFilter}
               AND ("validTo" IS NULL OR "validTo" > now())
             GROUP BY "type"`,
            sqlParams,
        )

        const entitiesByType: Record<string, number> = {}
        for (const row of typeRows) {
            entitiesByType[row.type as string] = row.count as number
        }

        return {
            entityCount: entityRow?.total ?? 0,
            edgeCount: edgeRow?.total ?? 0,
            memoriesWithEdges: edgeRow?.memories_with_edges ?? 0,
            retiredEntities: entityRow?.retired ?? 0,
            retiredEdges: edgeRow?.retired ?? 0,
            entitiesByType,
            entityObjectEdges: edgeRow?.entity_object_edges ?? 0,
            literalObjectEdges: edgeRow?.literal_object_edges ?? 0,
            manualEdges: edgeRow?.manual_edges ?? 0,
        }
    },

    /**
     * Subject + predicate facets for the memories list, so operators can slice
     * "everything about Caroline" or "every `plans_to`" instead of scrolling a
     * flat table. The data already exists in the KG — this is a GROUP BY over
     * live edges, not new extraction.
     *
     * Counts are DISTINCT memories, not edges: two edges pointing at the same
     * memory would otherwise inflate a facet past the number of rows the
     * corresponding filter actually returns, and a count that disagrees with
     * its own filter is worse than no count.
     *
     * Only edges with a `sourceMemoryId` participate — an edge that traces back
     * to no memory can't filter a memory list.
     *
     * NOTE for the UI: facets only cover memories that have edges at all. That
     * is a minority of a typical store (measured ~36% on QA), so the untagged
     * majority must stay reachable — never make a facet a required filter.
     */
    async getMemoryFacets(params: {
        platformId: string
        projectId: string | null
        limit?: number
    }): Promise<{
        subjects: { id: string, name: string, type: string, memories: number }[]
        predicates: { predicate: string, memories: number }[]
        memoriesWithEdges: number
    }> {
        const ds = databaseConnection()
        const limit = Math.min(Math.max(params.limit ?? 50, 1), 200)
        const scopeFilter = params.projectId
            ? `AND (e."projectId" IS NULL OR e."projectId" = $2)`
            : ''
        const sqlParams = params.projectId
            ? [params.platformId, params.projectId]
            : [params.platformId]

        const live = `e."sourceMemoryId" IS NOT NULL
                      AND (e."validTo" IS NULL OR e."validTo" > now())`

        // The column is `canonicalName` — `memory_entity` has no `name`. This
        // query referenced ent."name" and so returned 42703 (undefined_column)
        // on every call: the endpoint had never succeeded. Aliased back to
        // `name` to keep the response contract the callers already expect.
        const subjects = await ds.query(
            `SELECT ent."id", ent."canonicalName" AS "name", ent."type",
                    COUNT(DISTINCT e."sourceMemoryId")::int AS memories
             FROM "memory_edge" e
             JOIN "memory_entity" ent ON ent."id" = e."subjectId"
             WHERE e."platformId" = $1 ${scopeFilter} AND ${live}
               AND (ent."validTo" IS NULL OR ent."validTo" > now())
             GROUP BY ent."id", ent."canonicalName", ent."type"
             ORDER BY memories DESC, ent."canonicalName" ASC
             LIMIT ${limit}`,
            sqlParams,
        )

        const predicates = await ds.query(
            `SELECT e."predicate",
                    COUNT(DISTINCT e."sourceMemoryId")::int AS memories
             FROM "memory_edge" e
             WHERE e."platformId" = $1 ${scopeFilter} AND ${live}
             GROUP BY e."predicate"
             ORDER BY memories DESC, e."predicate" ASC
             LIMIT ${limit}`,
            sqlParams,
        )

        const [total] = await ds.query(
            `SELECT COUNT(DISTINCT e."sourceMemoryId")::int AS memories
             FROM "memory_edge" e
             WHERE e."platformId" = $1 ${scopeFilter} AND ${live}`,
            sqlParams,
        )

        return {
            subjects: subjects as { id: string, name: string, type: string, memories: number }[],
            predicates: predicates as { predicate: string, memories: number }[],
            memoriesWithEdges: total?.memories ?? 0,
        }
    },

    /**
     * Retire an edge from the graph by setting its `validTo`. Idempotent: a
     * second retire keeps the earliest `validTo`. Preserves history.
     */
    async retireEdge(params: {
        id: string
        platformId: string
        at?: Date
        /** CHANGE (default) bounds the edge at `at`. CORRECTION voids it —
         * see {@link MemoryEdgeRetirementKind}. */
        kind?: MemoryEdgeRetirementKind
        actorId?: string
        reason?: string
    }): Promise<MemoryEdge> {
        const existing = await edgeRepo().findOneByOrFail({ id: params.id })
        if (existing.platformId !== params.platformId) {
            throw new Error('Edge does not belong to this platform')
        }
        const kind = params.kind ?? MemoryEdgeRetirementKind.CHANGE
        const now = new Date()
        // A correction says the assertion was never true, so its valid-time
        // window collapses onto its own start rather than being bounded at a
        // later instant — no as-of query at any instant should return it.
        const at = kind === MemoryEdgeRetirementKind.CORRECTION
            ? new Date(existing.validFrom as unknown as string)
            : (params.at ?? now)
        if (existing.validTo && new Date(existing.validTo as unknown as string).getTime() <= at.getTime()) {
            return existing as unknown as MemoryEdge
        }
        // Who retired this, and whether they meant "it changed" or "it was
        // wrong", is the audit question — a bare validTo cannot answer it.
        const metadata = (params.actorId || params.reason || kind !== MemoryEdgeRetirementKind.CHANGE)
            ? {
                ...(existing.metadata ?? {}),
                [MEMORY_EDGE_RETIREMENT_KEY]: {
                    kind,
                    actorId: params.actorId,
                    reason: params.reason,
                    at: now.toISOString(),
                },
            }
            : existing.metadata
        await databaseConnection().query(
            `UPDATE "memory_edge"
             SET "validTo" = $1, "expiredAt" = $2, "metadata" = $3::jsonb, "updated" = now()
             WHERE "id" = $4`,
            [
                at.toISOString(),
                kind === MemoryEdgeRetirementKind.CORRECTION ? now.toISOString() : (existing.expiredAt ?? null),
                metadata === null || metadata === undefined ? null : JSON.stringify(metadata),
                params.id,
            ],
        )
        return (await edgeRepo().findOneByOrFail({ id: params.id })) as unknown as MemoryEdge
    },

    /**
     * Retire an entity by setting its `validTo`. Companion edges keep their
     * provenance back to source memories; future traversals just won't surface
     * the entity in current views.
     */
    async retireEntity(params: {
        id: string
        platformId: string
        at?: Date
    }): Promise<MemoryEntity> {
        const existing = await entityRepo().findOneByOrFail({ id: params.id })
        if (existing.platformId !== params.platformId) {
            throw new Error('Entity does not belong to this platform')
        }
        const at = params.at ?? new Date()
        if (existing.validTo && new Date(existing.validTo as unknown as string).getTime() <= at.getTime()) {
            return existing as unknown as MemoryEntity
        }
        await databaseConnection().query(
            `UPDATE "memory_entity" SET "validTo" = $1, "updated" = now() WHERE "id" = $2`,
            [at.toISOString(), params.id],
        )
        return (await entityRepo().findOneByOrFail({ id: params.id })) as unknown as MemoryEntity
    },

    /**
     * Extract entities + relationships from a memory's content and persist
     * them with `sourceMemoryId` pointing back to the originating memory.
     *
     * Delegates to the Rust engine's deterministic `extract_and_wire` gRPC
     * (regex-based: emails, @handles, "X Inc/Corp" org names, and a fixed
     * set of relationship predicates like "X works at Y", "X founded Y").
     * Zero LLM cost, high precision over recall. The TS-side LLM extractor
     * was retired when the memory product stripped the chatbot runtime —
     * the agentLLMProvider stub still in this repo throws by design.
     * Idempotent: the Rust resolver dedupes on canonical name + type.
     */
    async extractFromMemory(params: {
        memoryId: string
        content: string
        platformId: string
        projectId: string | null
        // The brain that owns this write; carried to the engine so KG rows
        // (edges) are tagged for per-brain isolation.
        brainId?: string
        chatbotId?: string
        chatIdentityId?: string
        locationId?: string
        scope?: MemoryScope
    }): Promise<{
        entitiesCreated: number
        edgesCreated: number
        skipped: boolean
        reason?: string
    }> {
        if (!isMemoryExtractionEnabled()) {
            return { entitiesCreated: 0, edgesCreated: 0, skipped: true, reason: 'AP_MEMORY_ENTITY_EXTRACTION_ENABLED is not set' }
        }
        if (!params.content || params.content.trim().length < 8) {
            return { entitiesCreated: 0, edgesCreated: 0, skipped: true, reason: 'content too short to extract' }
        }

        // Idempotency: if we already extracted this exact text, skip.
        // Stored hash differs from current md5 only when (a) extraction
        // never ran on this row, or (b) content was edited since.
        const contentHash = createHash('md5').update(params.content).digest('hex')
        const ds = databaseConnection()
        const [existing] = await ds.query(
            `SELECT "extractionContentHash" AS hash FROM "clawdbot_memory_item" WHERE "id" = $1`,
            [params.memoryId],
        ) as Array<{ hash: string | null }>
        if (existing?.hash === contentHash) {
            return { entitiesCreated: 0, edgesCreated: 0, skipped: true, reason: 'content unchanged since last extraction' }
        }

        // Subjects stock-limit gate (memory.subjects) — the headline billing
        // ladder. extract_and_wire resolves AND creates entities engine-side
        // (Rust), so the TS createEntity gate can't see this path; we pre-check
        // here instead. At the cap we PAUSE extraction (soft skip, not a throw)
        // rather than mint new subjects — extraction is a background step and
        // must never fail the originating memory write. Existing subjects keep
        // their memories; they just stop gaining new graph entities until the
        // platform upgrades. Unlimited (Enterprise) → null limit → no gate.
        const subjectLimit = await memoryQuotaService(log).getLimit(params.platformId, MemoryFeature.SUBJECTS)
        if (subjectLimit !== null && (await countActiveSubjects(params.platformId)) >= subjectLimit) {
            return { entitiesCreated: 0, edgesCreated: 0, skipped: true, reason: 'subject limit reached for plan' }
        }

        try {
            const stats = await memoryClient.extractAndWire(
                {
                    text: params.content,
                    sourceMemoryId: params.memoryId,
                    platformId: params.platformId,
                    projectId: params.projectId ?? undefined,
                    brainId: params.brainId,
                },
                { platformId: params.platformId, projectId: params.projectId ?? undefined },
            )
            await ds.query(
                `UPDATE "clawdbot_memory_item"
                   SET "extractionContentHash" = $1, "lastExtractionAt" = now()
                 WHERE "id" = $2`,
                [contentHash, params.memoryId],
            )
            return {
                entitiesCreated: stats.entitiesResolved,
                edgesCreated: stats.edgesCreated,
                skipped: stats.entitiesResolved === 0 && stats.edgesCreated === 0,
                reason: (stats.entitiesResolved === 0 && stats.edgesCreated === 0) ? 'no entities/edges matched' : undefined,
            }
        }
        catch (err) {
            log.warn({ err, memoryId: params.memoryId }, 'Memory extraction failed (Rust extract_and_wire)')
            return { entitiesCreated: 0, edgesCreated: 0, skipped: true, reason: err instanceof Error ? err.message : String(err) }
        }
    },
})

// ─── Internal helpers ────────────────────────────────────────────────

/** Cycle guard for {@link memoryGraphService.getEdgeHistory}. */
const MAX_REVISION_CHAIN = 200

/**
 * Merge a provenance record into an edge's metadata. Returns null rather than
 * `{}` when there is nothing to store, so unprovenanced writers keep producing
 * the exact rows they produced before.
 */
function withProvenance(
    metadata: Record<string, unknown> | undefined,
    provenance: MemoryEdgeProvenance | undefined,
): Record<string, unknown> | null {
    if (!provenance) return metadata ?? null
    // Strip undefined members — jsonb would otherwise store nothing for them
    // and a round-trip would not equal what the caller passed.
    const clean = Object.fromEntries(
        Object.entries(provenance).filter(([, v]) => v !== undefined),
    )
    return { ...(metadata ?? {}), [MEMORY_EDGE_PROVENANCE_KEY]: clean }
}

/** Shape one `memory_edge` row (joined to its object's name) as a revision. */
function rowToRevision(r: Record<string, unknown>, requestedId: string): MemoryEdgeRevision {
    const metadata = r.metadata as Record<string, unknown> | null
    const provenance = (metadata?.[MEMORY_EDGE_PROVENANCE_KEY] as MemoryEdgeProvenance | undefined) ?? null
    const retirement = (metadata?.[MEMORY_EDGE_RETIREMENT_KEY] as MemoryEdgeRevision['retirement']) ?? null
    const validTo = toIsoNullable(r.validTo)
    return {
        id: r.id as string,
        predicate: r.predicate as string,
        objectId: (r.objectId as string | null) ?? null,
        objectName: (r.object_name as string | null) ?? null,
        objectLiteral: (r.objectLiteral as string | null) ?? null,
        weight: r.weight as number,
        validFrom: toIso(r.validFrom),
        validTo,
        expiredAt: toIsoNullable(r.expiredAt),
        sourceMemoryId: (r.sourceMemoryId as string | null) ?? null,
        provenance,
        retirement,
        isRequested: r.id === requestedId,
        isCurrent: validTo === null,
    }
}

function toIso(v: unknown): string {
    if (v instanceof Date) return v.toISOString()
    if (typeof v === 'string') return v
    return new Date(v as string | number).toISOString()
}

function toIsoNullable(v: unknown): string | null {
    if (v === null || v === undefined) return null
    return toIso(v)
}

function rowToEntity(r: Record<string, unknown>, prefix: 's_' | 'o_'): MemoryEntity {
    return {
        id: r[`${prefix}id`] as string,
        platformId: r[`${prefix}platform`] as string,
        projectId: (r[`${prefix}project`] as string | null) ?? null,
        locationId: (r[`${prefix}location`] as string | null) ?? null,
        chatbotId: (r[`${prefix}chatbot`] as string | null) ?? null,
        chatIdentityId: (r[`${prefix}identity`] as string | null) ?? null,
        scope: r[`${prefix}scope`] as MemoryScope,
        type: r[`${prefix}type`] as MemoryEntityType,
        canonicalName: r[`${prefix}name`] as string,
        aliases: (r[`${prefix}aliases`] as string[] | null) ?? [],
        description: (r[`${prefix}description`] as string | null) ?? null,
        metadata: (r[`${prefix}metadata`] as Record<string, unknown> | null) ?? null,
        validFrom: toIso(r[`${prefix}valid_from`]),
        validTo: toIsoNullable(r[`${prefix}valid_to`]),
        supersededById: (r[`${prefix}superseded`] as string | null) ?? null,
        created: toIso(r[`${prefix}created`]),
        updated: toIso(r[`${prefix}updated`]),
    }
}
