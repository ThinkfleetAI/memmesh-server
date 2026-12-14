import {
    apId,
    KnowledgeBaseAccessAction,
    KnowledgeBaseAccessEvent,
    ListAccessEventsRequest,
    WithheldReason,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { databaseConnection } from '../database/database-connection'
import { KnowledgeBaseAccessEventEntity } from './knowledge-base-access-event.entity'

const accessEventRepo = repoFactory(KnowledgeBaseAccessEventEntity)

const DEFAULT_LIST_LIMIT = 50

/**
 * The usage-visibility surface: who read what, and what was kept from them.
 *
 * Recording the withheld side is the point. "Show me every answer that used
 * this document" only needs the granted ids, but "prove this contractor's
 * assistant never saw the M&A folder" cannot be answered from a log of
 * successes — an absence of records is equally consistent with the log being
 * broken. Writing down each refusal turns that into a positive claim.
 */
export const knowledgeBaseAccessEventService = (log: FastifyBaseLogger) => ({
    /**
     * Never throws. An audit write failing must not fail the read it describes
     * — a user losing their search results because logging broke is a worse
     * outcome than a gap in the trail, and the gap is visible in the record.
     */
    async record(params: {
        projectId: string
        brainId: string | null
        knowledgeBaseId: string
        principalId: string | null
        principalType?: string
        action: KnowledgeBaseAccessAction
        query: string | null
        grantedDocumentIds: string[]
        grantedChunkIds: string[]
        withheldDocumentIds: string[]
        withheldReason: WithheldReason | null
        latencyMs: number | null
    }): Promise<void> {
        try {
            await accessEventRepo().save({
                id: apId(),
                created: new Date().toISOString(),
                updated: new Date().toISOString(),
                projectId: params.projectId,
                brainId: params.brainId,
                knowledgeBaseId: params.knowledgeBaseId,
                principalId: params.principalId,
                principalType: params.principalType ?? 'USER',
                action: params.action,
                query: params.query,
                grantedDocumentIds: params.grantedDocumentIds,
                grantedChunkIds: params.grantedChunkIds,
                withheldDocumentIds: params.withheldDocumentIds,
                withheldReason: params.withheldReason,
                resultCount: params.grantedChunkIds.length,
                latencyMs: params.latencyMs,
            })
        }
        catch (error) {
            log.error({ error, knowledgeBaseId: params.knowledgeBaseId }, '[kb-access] failed to record access event')
        }
    },

    async list(params: {
        projectId: string
        request: ListAccessEventsRequest
    }): Promise<{ data: KnowledgeBaseAccessEvent[] }> {
        const { projectId, request } = params
        const limit = request.limit ?? DEFAULT_LIST_LIMIT

        const where: string[] = ['"projectId" = $1']
        const values: unknown[] = [projectId]
        const next = (value: unknown): string => {
            values.push(value)
            return `$${values.length}`
        }

        if (request.knowledgeBaseId !== undefined) {
            where.push(`"knowledgeBaseId" = ${next(request.knowledgeBaseId)}`)
        }
        if (request.principalId !== undefined) {
            where.push(`"principalId" = ${next(request.principalId)}`)
        }
        if (request.action !== undefined) {
            where.push(`"action" = ${next(request.action)}`)
        }
        if (request.createdAfter !== undefined) {
            where.push(`"created" >= ${next(request.createdAfter)}`)
        }
        if (request.createdBefore !== undefined) {
            where.push(`"created" <= ${next(request.createdBefore)}`)
        }
        if (request.documentId !== undefined) {
            // A document appears in an event either because it answered or
            // because it was withheld; both are things an auditor asks about.
            const asJson = next(JSON.stringify([request.documentId]))
            where.push(`("grantedDocumentIds" @> ${asJson}::jsonb OR "withheldDocumentIds" @> ${asJson}::jsonb)`)
        }

        const rows: KnowledgeBaseAccessEvent[] = await databaseConnection().query(
            `
            SELECT *
            FROM "knowledge_base_access_event"
            WHERE ${where.join(' AND ')}
            ORDER BY "created" DESC
            LIMIT ${next(limit)}
            `,
            values,
        )

        return { data: rows }
    },
})
