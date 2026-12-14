import {
    AgentMemoryBlock,
    apId,
    AppendMemoryBlockRequest,
    GetMemoryBlockRequest,
    ListMemoryBlocksRequest,
    MemoryScope,
    SetMemoryBlockRequest,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { IsNull } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { AgentMemoryBlockEntity } from './agent-memory-block-entity'
import { memoryAuditService } from './memory-audit-service'

const blockRepo = repoFactory(AgentMemoryBlockEntity)

/**
 * Cheap token-count estimate. The exact tokenizer varies by model
 * (cl100k_base vs o200k_base, sentence-piece, etc.) — for a "did this
 * block get too big" gate, the cheap heuristic of (chars / 4) is good
 * enough. Erring slightly long is the safe direction (we'd reject
 * sooner rather than letting a true overflow through).
 */
function estimateTokens(text: string): number {
    return Math.ceil(text.length / 4)
}

class BlockSizeExceededError extends Error {
    constructor(
        public readonly label: string,
        public readonly limitTokens: number,
        public readonly estimatedTokens: number,
    ) {
        super(`Block "${label}" would exceed sizeLimitTokens (${estimatedTokens} > ${limitTokens})`)
        this.name = 'BlockSizeExceededError'
    }
}

type OwnerCoords = {
    projectId: string | null
    locationId: string | null
    chatbotId: string | null
    chatIdentityId: string | null
    sessionKey: string | null
}

/**
 * Pick the scope from an explicit value, or infer from which owner
 * coordinate is most specific. Mirrors `determineScopeFromRequest`
 * in agent-memory-item-service.ts so block scoping behaves the same
 * as item scoping.
 */
function deriveScope(
    explicit: MemoryScope | undefined,
    coords: OwnerCoords,
): MemoryScope {
    if (explicit) return explicit
    if (coords.sessionKey) return MemoryScope.SESSION
    if (coords.chatIdentityId) return MemoryScope.USER
    if (coords.chatbotId) return MemoryScope.AGENT
    if (coords.locationId) return MemoryScope.LOCATION
    if (coords.projectId) return MemoryScope.PROJECT
    return MemoryScope.PLATFORM
}

function resolveOwnerCoords(
    request: {
        locationId?: string
        chatbotId?: string
        chatIdentityId?: string
        sessionKey?: string
    },
    projectId: string | null,
): OwnerCoords {
    return {
        projectId,
        locationId: request.locationId ?? null,
        chatbotId: request.chatbotId ?? null,
        chatIdentityId: request.chatIdentityId ?? null,
        sessionKey: request.sessionKey ?? null,
    }
}

/**
 * Build a TypeORM where clause that matches NULLs exactly. Without
 * IsNull() coordinates default to `undefined` (which TypeORM strips),
 * which would let a PROJECT-scoped block collide with a LOCATION-scoped
 * one when fetching by label.
 */
function exactCoordsWhere(
    platformId: string,
    scope: MemoryScope,
    label: string,
    coords: OwnerCoords,
): Record<string, unknown> {
    return {
        platformId,
        scope,
        label,
        projectId: coords.projectId ?? IsNull(),
        locationId: coords.locationId ?? IsNull(),
        chatbotId: coords.chatbotId ?? IsNull(),
        chatIdentityId: coords.chatIdentityId ?? IsNull(),
        sessionKey: coords.sessionKey ?? IsNull(),
    }
}

export const agentMemoryBlockService = (log: FastifyBaseLogger) => ({
    /**
     * Fetch a single block by (scope, owner-coords, label). Returns null
     * if not found.
     */
    async get(params: {
        platformId: string
        projectId: string | null
        request: GetMemoryBlockRequest
        actor?: string
    }): Promise<AgentMemoryBlock | null> {
        const { platformId, projectId, request, actor = 'system' } = params
        const coords = resolveOwnerCoords(request, projectId)
        const scope = deriveScope(request.scope, coords)
        const block = await blockRepo().findOne({
            where: exactCoordsWhere(platformId, scope, request.label, coords),
        })
        memoryAuditService(log).record({
            platformId,
            projectId,
            actor,
            eventType: 'block_get',
            scope,
            memoryIds: block ? [block.id] : [],
            metadata: { label: request.label, found: block != null },
        })
        return block
    },

    /**
     * Replace a block's value (creating it if absent). Increments the
     * version on every write — callers can use that for optimistic
     * concurrency if they care.
     */
    async set(params: {
        platformId: string
        projectId: string | null
        editorId: string
        request: SetMemoryBlockRequest
    }): Promise<AgentMemoryBlock> {
        const { platformId, projectId, editorId, request } = params
        const coords = resolveOwnerCoords(request, projectId)
        const scope = deriveScope(request.scope, coords)

        const existing = await blockRepo().findOne({
            where: exactCoordsWhere(platformId, scope, request.label, coords),
        })

        // Size check: reject writes that would exceed sizeLimitTokens.
        // The new limit (if caller is updating it) takes precedence over
        // the existing one — but the new value must still fit under it.
        const effectiveLimit = request.sizeLimitTokens ?? existing?.sizeLimitTokens ?? 1000
        const estimated = estimateTokens(request.value)
        if (estimated > effectiveLimit) {
            throw new BlockSizeExceededError(request.label, effectiveLimit, estimated)
        }

        const now = new Date().toISOString()

        if (existing) {
            await blockRepo().update(
                { id: existing.id },
                {
                    value: request.value,
                    sizeLimitTokens: request.sizeLimitTokens ?? existing.sizeLimitTokens,
                    importance: request.importance ?? existing.importance,
                    lastEditedBy: editorId,
                    lastEditedAt: now,
                    version: existing.version + 1,
                },
            )
            return blockRepo().findOneByOrFail({ id: existing.id })
        }

        const block = blockRepo().create({
            id: apId(),
            platformId,
            projectId: coords.projectId,
            locationId: coords.locationId,
            chatbotId: coords.chatbotId,
            chatIdentityId: coords.chatIdentityId,
            sessionKey: coords.sessionKey,
            scope,
            label: request.label,
            value: request.value,
            sizeLimitTokens: request.sizeLimitTokens ?? 1000,
            importance: request.importance ?? 0.5,
            lastEditedBy: editorId,
            lastEditedAt: now,
            version: 1,
        })
        return blockRepo().save(block)
    },

    /**
     * Append content to a block, creating it if absent. Caller controls
     * the separator (default '\n'). Note: does NOT enforce sizeLimitTokens
     * yet — that's TIER 2 work alongside the consolidator's compaction.
     */
    async append(params: {
        platformId: string
        projectId: string | null
        editorId: string
        request: AppendMemoryBlockRequest
    }): Promise<AgentMemoryBlock> {
        const { platformId, projectId, editorId, request } = params
        const coords = resolveOwnerCoords(request, projectId)
        const scope = deriveScope(request.scope, coords)

        const existing = await blockRepo().findOne({
            where: exactCoordsWhere(platformId, scope, request.label, coords),
        })

        if (!existing) {
            return this.set({
                platformId,
                projectId,
                editorId,
                request: {
                    scope: request.scope,
                    locationId: request.locationId,
                    chatbotId: request.chatbotId,
                    chatIdentityId: request.chatIdentityId,
                    sessionKey: request.sessionKey,
                    label: request.label,
                    value: request.content,
                },
            })
        }

        const separator = request.separator ?? '\n'
        const newValue = `${existing.value}${separator}${request.content}`

        // Size check: same gate as set(). Caller must reduce the block
        // (forget + recreate) or compact it themselves before append
        // succeeds when over-limit.
        const estimated = estimateTokens(newValue)
        if (estimated > existing.sizeLimitTokens) {
            throw new BlockSizeExceededError(request.label, existing.sizeLimitTokens, estimated)
        }

        await blockRepo().update(
            { id: existing.id },
            {
                value: newValue,
                lastEditedBy: editorId,
                lastEditedAt: new Date().toISOString(),
                version: existing.version + 1,
            },
        )
        return blockRepo().findOneByOrFail({ id: existing.id })
    },

    /**
     * List blocks visible at a scope. Filters on whichever owner
     * coordinates the caller passes; omits NULL-matching to keep the
     * query simple (callers wanting exact NULL semantics use get()).
     */
    async list(params: {
        platformId: string
        projectId: string | null
        request: ListMemoryBlocksRequest
        actor?: string
    }): Promise<AgentMemoryBlock[]> {
        const { platformId, projectId, request, actor = 'system' } = params
        const where: Record<string, unknown> = { platformId }
        if (request.scope) where.scope = request.scope
        if (projectId) where.projectId = projectId
        if (request.locationId) where.locationId = request.locationId
        if (request.chatbotId) where.chatbotId = request.chatbotId
        if (request.chatIdentityId) where.chatIdentityId = request.chatIdentityId
        if (request.sessionKey) where.sessionKey = request.sessionKey

        const rows = await blockRepo().find({
            where,
            order: { importance: 'DESC', lastEditedAt: 'DESC' },
            take: request.limit ?? 50,
        })
        memoryAuditService(log).record({
            platformId,
            projectId,
            actor,
            eventType: 'block_list',
            scope: request.scope ?? null,
            memoryIds: rows.map((r) => r.id),
            metadata: { locationId: request.locationId, chatbotId: request.chatbotId },
        })
        return rows
    },

    /**
     * Hard-delete a block. Use forget-style soft delete on memory items
     * for compliance; blocks are curated state and a hard delete is
     * the right semantic when an agent decides a block is no longer
     * needed.
     */
    async delete(params: {
        platformId: string
        projectId: string | null
        request: GetMemoryBlockRequest
    }): Promise<boolean> {
        const block = await this.get(params)
        if (!block) return false
        await blockRepo().delete({ id: block.id })
        return true
    },
})
