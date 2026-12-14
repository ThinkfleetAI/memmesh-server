import { apId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { MemoryAuditEventEntity, type MemoryAuditEventRow } from './memory-audit-event-entity'

const auditRepo = repoFactory(MemoryAuditEventEntity)

export type MemoryAuditEventType =
    | 'search'
    | 'list'
    | 'prompt'
    | 'block_get'
    | 'block_list'
    | 'graph_edge_create'
    | 'graph_edge_revise'
    | 'graph_edge_retire'
    // Brain access decisions. Two types rather than one with the verdict in
    // metadata, because "show me every denied cross-brain read" is the query a
    // compliance review actually runs, and it should be an indexed eventType
    // filter rather than a scan over JSON.
    | 'brain_access'
    | 'brain_access_denied'

export type RecordMemoryAuditEventParams = {
    platformId: string
    projectId: string | null
    actor: string
    eventType: MemoryAuditEventType
    query?: string | null
    scope?: string | null
    memoryIds?: string[]
    resultCount?: number
    metadata?: Record<string, unknown>
}

/**
 * Append-only audit log for memory reads. Every retrieval surface
 * (search, list, prompt assembly, block get/list) writes one row per
 * call. Fire-and-forget — a failed audit write degrades observability
 * but must not break the actual retrieval the caller is waiting on.
 */
export const memoryAuditService = (log: FastifyBaseLogger) => ({
    record(params: RecordMemoryAuditEventParams): void {
        const ids = params.memoryIds && params.memoryIds.length > 0
            ? params.memoryIds.join(',')
            : null
        const row: MemoryAuditEventRow = {
            id: apId(),
            created: new Date().toISOString(),
            platformId: params.platformId,
            projectId: params.projectId,
            actor: params.actor.substring(0, 128),
            eventType: params.eventType,
            query: params.query ? params.query.substring(0, 4000) : null,
            scope: params.scope ?? null,
            memoryIds: ids,
            resultCount: params.resultCount ?? params.memoryIds?.length ?? 0,
            metadata: params.metadata ?? null,
        }
        auditRepo().save(row).catch((err) => {
            log.debug({ err, eventType: params.eventType }, 'memory audit write failed (non-fatal)')
        })
    },

    /**
     * Query the audit log — the load-bearing read path for governance
     * dashboards and Shield evidence packs.
     */
    async query(params: {
        platformId: string
        projectId?: string
        actor?: string
        eventType?: MemoryAuditEventType
        since?: string
        until?: string
        limit?: number
        offset?: number
    }): Promise<MemoryAuditEventRow[]> {
        const where: Record<string, unknown> = { platformId: params.platformId }
        if (params.projectId) where.projectId = params.projectId
        if (params.actor) where.actor = params.actor
        if (params.eventType) where.eventType = params.eventType

        const rows = await auditRepo().find({
            where,
            order: { created: 'DESC' },
            take: Math.min(params.limit ?? 100, 1000),
            skip: params.offset ?? 0,
        })

        // Time range filtering done in JS to keep the where dict simple.
        // Audit queries are admin-only and not in the hot path.
        return rows.filter((r) => {
            if (params.since && r.created < params.since) return false
            if (params.until && r.created > params.until) return false
            return true
        })
    },
})
