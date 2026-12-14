import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import {
    DocumentAccessPolicy,
    DocumentSensitivity,
    SensitiveFlag,
} from './knowledge-base-governance'

export enum KnowledgeBaseDocumentStatus {
    PENDING = 'PENDING',
    PROCESSING = 'PROCESSING',
    READY = 'READY',
    ERROR = 'ERROR',
}

export const KnowledgeBase = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    /**
     * The brain that owns this knowledge base. Null for project-level knowledge
     * bases that predate brains.
     */
    brainId: Nullable(Type.String()),
    name: Type.String(),
    description: Type.Union([Type.String(), Type.Null()]),
    embeddingProvider: Type.String(),
    embeddingModel: Type.String(),
    embeddingDimension: Type.Number(),
    chunkSize: Type.Number(),
    chunkOverlap: Type.Number(),
    documentCount: Type.Number(),
    chunkCount: Type.Number(),
})
export type KnowledgeBase = Static<typeof KnowledgeBase>

export const KnowledgeBaseDocument = Type.Object({
    ...BaseModelSchema,
    knowledgeBaseId: Type.String(),
    projectId: Type.String(),
    folderId: Type.Union([Type.String(), Type.Null()]),
    fileId: Type.String(),
    fileName: Type.String(),
    fileSize: Type.Number(),
    mimeType: Type.String(),
    status: Type.Enum(KnowledgeBaseDocumentStatus),
    chunkCount: Type.Number(),
    errorMessage: Type.Union([Type.String(), Type.Null()]),
    sourceId: Type.Union([Type.String(), Type.Null()]),
    sourceExternalId: Type.Union([Type.String(), Type.Null()]),
    addedByUserId: Type.Union([Type.String(), Type.Null()]),
    addedByName: Type.Union([Type.String(), Type.Null()]),
    // ─── Governance (the document is the ACL anchor) ─────────────────
    sensitivity: Type.Enum(DocumentSensitivity),
    /** Detector output. Annotation only — never overrides `sensitivity`. */
    sensitiveFlags: Nullable(Type.Array(Type.Enum(SensitiveFlag))),
    /** Null is interpreted as fail-closed, not as open. */
    accessPolicy: Nullable(DocumentAccessPolicy),
    /** Conflict-rule tier; higher outranks lower. */
    authority: Type.Number(),
    /** Soft delete so deletion propagation keeps its audit trail. */
    deletedAt: Nullable(Type.String()),
    /** When the source ACL was last mirrored; drives the staleness check. */
    aclSyncedAt: Nullable(Type.String()),
})
export type KnowledgeBaseDocument = Static<typeof KnowledgeBaseDocument>

export const KnowledgeBaseFolder = Type.Object({
    ...BaseModelSchema,
    knowledgeBaseId: Type.String(),
    projectId: Type.String(),
    parentFolderId: Type.Union([Type.String(), Type.Null()]),
    name: Type.String(),
})
export type KnowledgeBaseFolder = Static<typeof KnowledgeBaseFolder>

export const CreateKnowledgeBaseFolderRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 256 }),
    parentFolderId: Type.Optional(Type.Union([Type.String(), Type.Null()])),
})
export type CreateKnowledgeBaseFolderRequest = Static<typeof CreateKnowledgeBaseFolderRequest>

export const UpdateKnowledgeBaseFolderRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 256 })),
    parentFolderId: Type.Optional(Type.Union([Type.String(), Type.Null()])),
})
export type UpdateKnowledgeBaseFolderRequest = Static<typeof UpdateKnowledgeBaseFolderRequest>

export const MoveDocumentRequest = Type.Object({
    folderId: Type.Union([Type.String(), Type.Null()]),
})
export type MoveDocumentRequest = Static<typeof MoveDocumentRequest>

export const KnowledgeBaseChunk = Type.Object({
    ...BaseModelSchema,
    knowledgeBaseId: Type.String(),
    documentId: Type.String(),
    projectId: Type.String(),
    content: Type.String(),
    chunkIndex: Type.Number(),
    tokenCount: Type.Union([Type.Number(), Type.Null()]),
})
export type KnowledgeBaseChunk = Static<typeof KnowledgeBaseChunk>

export const CreateKnowledgeBaseRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 256 }),
    description: Type.Optional(Type.String({ maxLength: 2048 })),
    embeddingProvider: Type.String(),
    embeddingModel: Type.String(),
    embeddingDimension: Type.Number({ minimum: 1, maximum: 8192 }),
    chunkSize: Type.Optional(Type.Number({ minimum: 64, maximum: 8192 })),
    chunkOverlap: Type.Optional(Type.Number({ minimum: 0, maximum: 4096 })),
})
export type CreateKnowledgeBaseRequest = Static<typeof CreateKnowledgeBaseRequest>

export const UpdateKnowledgeBaseRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 256 })),
    description: Type.Optional(Type.String({ maxLength: 2048 })),
})
export type UpdateKnowledgeBaseRequest = Static<typeof UpdateKnowledgeBaseRequest>

export const CreateManualEntryRequest = Type.Object({
    title: Type.String({ minLength: 1, maxLength: 256 }),
    content: Type.String({ minLength: 1, maxLength: 100000 }),
})
export type CreateManualEntryRequest = Static<typeof CreateManualEntryRequest>

export const SearchKnowledgeBaseRequest = Type.Object({
    query: Type.String({ minLength: 1 }),
    knowledgeBaseIds: Type.Array(Type.String(), { minItems: 1 }),
    topK: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    similarityThreshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
})
export type SearchKnowledgeBaseRequest = Static<typeof SearchKnowledgeBaseRequest>

export const SearchResult = Type.Object({
    chunkId: Type.String(),
    documentId: Type.String(),
    documentName: Type.String(),
    knowledgeBaseId: Type.String(),
    knowledgeBaseName: Type.String(),
    content: Type.String(),
    similarity: Type.Number(),
    chunkIndex: Type.Number(),
    sensitivity: Type.Enum(DocumentSensitivity),
    authority: Type.Number(),
})
export type SearchResult = Static<typeof SearchResult>

export const SearchKnowledgeBaseResponse = Type.Object({
    results: Type.Array(SearchResult),
    /**
     * How many documents the caller was not permitted to see. Count only — the
     * ids would leak the existence of restricted material to the caller, while
     * the full detail is kept in the access event for auditors.
     */
    withheldCount: Type.Number(),
})
export type SearchKnowledgeBaseResponse = Static<typeof SearchKnowledgeBaseResponse>

// ─── Lookup (LLM-grounded answer over retrieved chunks) ──────────────

export const LookupKnowledgeBaseRequest = Type.Object({
    query: Type.String({ minLength: 1, maxLength: 1000 }),
    knowledgeBaseIds: Type.Array(Type.String(), { minItems: 1 }),
    topK: Type.Optional(Type.Number({ minimum: 1, maximum: 20 })),
    similarityThreshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
})
export type LookupKnowledgeBaseRequest = Static<typeof LookupKnowledgeBaseRequest>

export const LookupCitation = Type.Object({
    chunkId: Type.String(),
    documentId: Type.String(),
    documentName: Type.String(),
    knowledgeBaseId: Type.String(),
    knowledgeBaseName: Type.String(),
    sourceExternalId: Type.Optional(Type.Union([Type.String(), Type.Null()])),
    snippet: Type.String(),
    similarity: Type.Number(),
})
export type LookupCitation = Static<typeof LookupCitation>

export const LookupKnowledgeBaseResponse = Type.Object({
    answer: Type.String(),
    bullets: Type.Array(Type.String()),
    citations: Type.Array(LookupCitation),
    grounded: Type.Boolean(),
    cost: Type.Object({
        chunksRetrieved: Type.Number(),
        latencyMs: Type.Number(),
        cached: Type.Boolean(),
    }),
})
export type LookupKnowledgeBaseResponse = Static<typeof LookupKnowledgeBaseResponse>

export * from './knowledge-base-source'
export * from './knowledge-base-governance'
