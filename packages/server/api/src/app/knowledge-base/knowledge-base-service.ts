import {
    ActivepiecesError,
    AIProviderName,
    apId,
    CreateKnowledgeBaseRequest,
    DocumentAuthority,
    DocumentSensitivity,
    ErrorCode,
    KnowledgeBase,
    KnowledgeBaseAccessAction,
    KnowledgeBaseDocument,
    KnowledgeBaseDocumentStatus,
    SearchKnowledgeBaseResponse,
    SearchResult,
    UpdateDocumentGovernanceRequest,
    UpdateKnowledgeBaseRequest,
    WithheldReason,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { IsNull } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { databaseConnection } from '../database/database-connection'
import { chunkingService } from './chunking.service'
import { documentParserService } from './document-parser.service'
import { embeddingService } from './embedding.service'
import {
    AccessPrincipal,
    buildVisibilityPredicate,
    DEFAULT_SENSITIVITY_CEILING,
    defaultAccessPolicy,
} from './knowledge-base-access'
import { knowledgeBaseAccessEventService } from './knowledge-base-access-event-service'
import { KnowledgeBaseChunkEntity } from './knowledge-base-chunk.entity'
import { KnowledgeBaseDocumentEntity } from './knowledge-base-document.entity'
import { KnowledgeBaseEntity } from './knowledge-base.entity'

const knowledgeBaseRepo = repoFactory(KnowledgeBaseEntity)
const documentRepo = repoFactory(KnowledgeBaseDocumentEntity)
const chunkRepo = repoFactory(KnowledgeBaseChunkEntity)

const DEFAULT_TOP_K = 10
const DEFAULT_SIMILARITY_THRESHOLD = 0.3
/**
 * How many withheld documents to name in one audit event. The reason is
 * recorded regardless; this caps the row size when a broadly-restricted corpus
 * is queried by someone with narrow access.
 */
const MAX_AUDITED_WITHHELD = 50

export const knowledgeBaseService = (log: FastifyBaseLogger) => ({
    async create(params: {
        projectId: string
        brainId: string | null
        request: CreateKnowledgeBaseRequest
    }): Promise<KnowledgeBase> {
        const { projectId, brainId, request } = params
        const now = new Date().toISOString()

        return knowledgeBaseRepo().save({
            id: apId(),
            created: now,
            updated: now,
            projectId,
            brainId,
            name: request.name,
            description: request.description ?? null,
            embeddingProvider: request.embeddingProvider,
            embeddingModel: request.embeddingModel,
            embeddingDimension: request.embeddingDimension,
            chunkSize: request.chunkSize ?? 512,
            chunkOverlap: request.chunkOverlap ?? 50,
            documentCount: 0,
            chunkCount: 0,
        })
    },

    async list(params: { projectId: string, brainId?: string }): Promise<{ data: KnowledgeBase[] }> {
        const { projectId, brainId } = params
        const data = await knowledgeBaseRepo().findBy(
            brainId === undefined ? { projectId } : { projectId, brainId },
        )
        return { data }
    },

    async getOneOrThrow(params: { id: string, projectId: string }): Promise<KnowledgeBase> {
        const found = await knowledgeBaseRepo().findOneBy({ id: params.id, projectId: params.projectId })
        if (found === null) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'knowledge_base', entityId: params.id },
            })
        }
        return found
    },

    async update(params: {
        id: string
        projectId: string
        request: UpdateKnowledgeBaseRequest
    }): Promise<KnowledgeBase> {
        const existing = await this.getOneOrThrow({ id: params.id, projectId: params.projectId })
        return knowledgeBaseRepo().save({
            ...existing,
            name: params.request.name ?? existing.name,
            description: params.request.description ?? existing.description,
            updated: new Date().toISOString(),
        })
    },

    async delete(params: { id: string, projectId: string }): Promise<void> {
        await this.getOneOrThrow({ id: params.id, projectId: params.projectId })
        await knowledgeBaseRepo().delete({ id: params.id, projectId: params.projectId })
    },

    /**
     * Parse, chunk, embed and store a document.
     *
     * The access policy is written here, at ingest, rather than being left for
     * the read path to infer. That is what allows retrieval to treat a null
     * policy as fail-closed: every document that came through this path has
     * one, so a null means something bypassed it.
     */
    async ingest(params: {
        knowledgeBaseId: string
        projectId: string
        platformId: string
        data: Buffer
        fileName: string
        mimeType: string
        fileId?: string | null
        sourceId?: string | null
        sourceExternalId?: string | null
        addedByUserId?: string | null
        addedByName?: string | null
        sensitivity?: DocumentSensitivity
        authority?: number
        accessPolicy?: KnowledgeBaseDocument['accessPolicy']
    }): Promise<KnowledgeBaseDocument> {
        const knowledgeBase = await this.getOneOrThrow({
            id: params.knowledgeBaseId,
            projectId: params.projectId,
        })

        if (!documentParserService.isSupportedMimeType(params.mimeType)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `unsupported mime type: ${params.mimeType}` },
            })
        }

        const now = new Date().toISOString()
        const document: KnowledgeBaseDocument = await documentRepo().save({
            id: apId(),
            created: now,
            updated: now,
            knowledgeBaseId: params.knowledgeBaseId,
            projectId: params.projectId,
            folderId: null,
            fileId: params.fileId ?? null,
            fileName: params.fileName,
            fileSize: params.data.length,
            mimeType: params.mimeType,
            status: KnowledgeBaseDocumentStatus.PROCESSING,
            chunkCount: 0,
            errorMessage: null,
            sourceId: params.sourceId ?? null,
            sourceExternalId: params.sourceExternalId ?? null,
            addedByUserId: params.addedByUserId ?? null,
            addedByName: params.addedByName ?? null,
            sensitivity: params.sensitivity ?? DocumentSensitivity.INTERNAL,
            sensitiveFlags: null,
            accessPolicy: params.accessPolicy ?? defaultAccessPolicy(),
            authority: params.authority ?? DocumentAuthority.STANDARD,
            deletedAt: null,
            // A synced document's ACL is only as fresh as this stamp; a manual
            // upload has no source ACL, so it stays null and the staleness
            // check skips it.
            aclSyncedAt: params.sourceId === undefined || params.sourceId === null ? null : now,
        } as KnowledgeBaseDocument)

        try {
            const text = await documentParserService.parse({
                data: params.data,
                mimeType: params.mimeType,
                fileName: params.fileName,
            })

            const chunks = chunkingService.chunk({
                text,
                chunkSize: knowledgeBase.chunkSize,
                chunkOverlap: knowledgeBase.chunkOverlap,
            })

            if (chunks.length > 0) {
                const embeddings = await embeddingService(log).generateEmbeddings({
                    platformId: params.platformId,
                    provider: knowledgeBase.embeddingProvider as AIProviderName,
                    model: knowledgeBase.embeddingModel,
                    texts: chunks.map((chunk) => chunk.content),
                })

                await chunkRepo().save(chunks.map((chunk, index) => ({
                    id: apId(),
                    created: now,
                    updated: now,
                    knowledgeBaseId: params.knowledgeBaseId,
                    documentId: document.id,
                    projectId: params.projectId,
                    content: chunk.content,
                    chunkIndex: chunk.chunkIndex,
                    tokenCount: null,
                    embedding: toVectorLiteral(embeddings[index]),
                })))
            }

            const stored = await documentRepo().save({
                ...document,
                status: KnowledgeBaseDocumentStatus.READY,
                chunkCount: chunks.length,
                updated: new Date().toISOString(),
            })

            await knowledgeBaseRepo().save({
                ...knowledgeBase,
                documentCount: knowledgeBase.documentCount + 1,
                chunkCount: knowledgeBase.chunkCount + chunks.length,
                updated: new Date().toISOString(),
            })

            return stored
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            log.error({ error, documentId: document.id }, '[kb] ingest failed')
            return documentRepo().save({
                ...document,
                status: KnowledgeBaseDocumentStatus.ERROR,
                errorMessage: message,
                updated: new Date().toISOString(),
            })
        }
    },

    /**
     * Governed vector search.
     *
     * Two queries, deliberately. The first applies the access predicate inside
     * the WHERE clause alongside the vector ordering, so the caller gets a full
     * top-k drawn from what they may see rather than a truncated one. The
     * second asks the mirror-image question — what matched but was withheld —
     * purely to make the audit trail able to prove a negative. Both use the
     * same index; neither is a post-filter over the other's results.
     */
    async search(params: {
        knowledgeBaseId: string
        projectId: string
        platformId: string
        principal: AccessPrincipal
        query: string
        topK?: number
        similarityThreshold?: number
        sensitivityCeiling?: DocumentSensitivity
    }): Promise<SearchKnowledgeBaseResponse> {
        const startedAt = Date.now()
        const knowledgeBase = await this.getOneOrThrow({
            id: params.knowledgeBaseId,
            projectId: params.projectId,
        })

        const topK = params.topK ?? DEFAULT_TOP_K
        const threshold = params.similarityThreshold ?? DEFAULT_SIMILARITY_THRESHOLD
        const ceiling = params.sensitivityCeiling ?? DEFAULT_SENSITIVITY_CEILING

        const [queryEmbedding] = await embeddingService(log).generateEmbeddings({
            platformId: params.platformId,
            provider: knowledgeBase.embeddingProvider as AIProviderName,
            model: knowledgeBase.embeddingModel,
            texts: [params.query],
        })
        const vector = toVectorLiteral(queryEmbedding)

        // $1 vector, $2 knowledgeBaseId, $3 threshold — the predicate builder is
        // told exactly how many are already spoken for. Getting this offset
        // wrong is how a filter silently compares against the wrong value and
        // returns an empty set that reads as "no matches" instead of as a bug.
        const baseParams: unknown[] = [vector, params.knowledgeBaseId, threshold]
        const visible = buildVisibilityPredicate({
            alias: 'd',
            principal: params.principal,
            paramOffset: baseParams.length,
            sensitivityCeiling: ceiling,
        })

        const grantedRows: GrantedRow[] = await databaseConnection().query(
            `
            SELECT c."id" AS "chunkId",
                   c."documentId",
                   c."content",
                   c."chunkIndex",
                   d."fileName" AS "documentName",
                   d."sensitivity",
                   d."authority",
                   1 - (c."embedding" <=> $1::vector) AS "similarity"
            FROM "knowledge_base_chunk" c
            JOIN "knowledge_base_document" d ON d."id" = c."documentId"
            WHERE c."knowledgeBaseId" = $2
              AND c."embedding" IS NOT NULL
              AND 1 - (c."embedding" <=> $1::vector) >= $3
              AND ${visible.sql}
            ORDER BY c."embedding" <=> $1::vector
            LIMIT $${visible.nextParamIndex + 1}
            `,
            [...baseParams, ...visible.params, topK],
        )

        // The mirror image: same neighbourhood, inverted predicate. Audit only —
        // the ids never reach the caller.
        const withheldVisible = buildVisibilityPredicate({
            alias: 'd',
            principal: params.principal,
            paramOffset: baseParams.length,
            sensitivityCeiling: ceiling,
        })
        const withheldRows: WithheldRow[] = await databaseConnection().query(
            `
            SELECT DISTINCT d."id" AS "documentId",
                   d."accessPolicy",
                   d."sensitivity"
            FROM "knowledge_base_chunk" c
            JOIN "knowledge_base_document" d ON d."id" = c."documentId"
            WHERE c."knowledgeBaseId" = $2
              AND c."embedding" IS NOT NULL
              AND 1 - (c."embedding" <=> $1::vector) >= $3
              AND d."deletedAt" IS NULL
              AND NOT (${withheldVisible.sql})
            LIMIT $${withheldVisible.nextParamIndex + 1}
            `,
            [...baseParams, ...withheldVisible.params, MAX_AUDITED_WITHHELD],
        )

        const results: SearchResult[] = grantedRows.map((row) => ({
            chunkId: row.chunkId,
            documentId: row.documentId,
            documentName: row.documentName,
            knowledgeBaseId: params.knowledgeBaseId,
            knowledgeBaseName: knowledgeBase.name,
            content: row.content,
            similarity: Number(row.similarity),
            chunkIndex: row.chunkIndex,
            sensitivity: row.sensitivity,
            authority: Number(row.authority),
        }))

        await knowledgeBaseAccessEventService(log).record({
            projectId: params.projectId,
            brainId: knowledgeBase.brainId ?? null,
            knowledgeBaseId: params.knowledgeBaseId,
            principalId: params.principal.userId,
            action: KnowledgeBaseAccessAction.SEARCH,
            query: params.query,
            grantedDocumentIds: [...new Set(results.map((result) => result.documentId))],
            grantedChunkIds: results.map((result) => result.chunkId),
            withheldDocumentIds: withheldRows.map((row) => row.documentId),
            withheldReason: withheldRows.length === 0 ? null : WithheldReason.NOT_PERMITTED,
            latencyMs: Date.now() - startedAt,
        })

        return {
            results,
            // Count only: naming the documents would tell the caller that
            // restricted material exists and roughly what it says. The detail
            // lives in the access event, where auditors can reach it.
            withheldCount: withheldRows.length,
        }
    },

    async listDocuments(params: {
        knowledgeBaseId: string
        projectId: string
    }): Promise<{ data: KnowledgeBaseDocument[] }> {
        const data = await documentRepo().findBy({
            knowledgeBaseId: params.knowledgeBaseId,
            projectId: params.projectId,
            deletedAt: IsNull(),
        })
        return { data }
    },

    /**
     * Reclassify a document. Sensitivity is a policy decision a human owns, so
     * it is only ever set through an explicit call like this one — the ingest
     * detector may annotate `sensitiveFlags`, never this.
     */
    async updateGovernance(params: {
        documentId: string
        knowledgeBaseId: string
        projectId: string
        request: UpdateDocumentGovernanceRequest
    }): Promise<KnowledgeBaseDocument> {
        const document = await documentRepo().findOneBy({
            id: params.documentId,
            knowledgeBaseId: params.knowledgeBaseId,
            projectId: params.projectId,
        })
        if (document === null) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'knowledge_base_document', entityId: params.documentId },
            })
        }

        return documentRepo().save({
            ...document,
            sensitivity: params.request.sensitivity ?? document.sensitivity,
            authority: params.request.authority ?? document.authority,
            accessPolicy: params.request.accessPolicy ?? document.accessPolicy,
            updated: new Date().toISOString(),
        })
    },

    /**
     * Soft delete. Deletion propagation from a source system has to cascade
     * visibility to everything derived from the document, and a hard delete
     * would take the audit trail proving the cascade happened with it.
     */
    async softDeleteDocument(params: {
        documentId: string
        knowledgeBaseId: string
        projectId: string
    }): Promise<void> {
        await documentRepo().update(
            {
                id: params.documentId,
                knowledgeBaseId: params.knowledgeBaseId,
                projectId: params.projectId,
            },
            { deletedAt: new Date().toISOString() },
        )
    },
})

type GrantedRow = {
    chunkId: string
    documentId: string
    documentName: string
    content: string
    chunkIndex: number
    sensitivity: DocumentSensitivity
    authority: number
    similarity: string
}

type WithheldRow = {
    documentId: string
}

/** pgvector's text input format. */
function toVectorLiteral(embedding: number[] | undefined): string {
    if (embedding === undefined) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'embedding provider returned no vector' },
        })
    }
    return `[${embedding.join(',')}]`
}
