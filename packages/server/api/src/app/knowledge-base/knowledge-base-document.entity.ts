import { DocumentAuthority, DocumentSensitivity, KnowledgeBaseDocument } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

export type KnowledgeBaseDocumentSchema = KnowledgeBaseDocument

export const KnowledgeBaseDocumentEntity = new EntitySchema<KnowledgeBaseDocumentSchema>({
    name: 'knowledge_base_document',
    columns: {
        ...BaseColumnSchemaPart,
        knowledgeBaseId: ApIdSchema,
        projectId: ApIdSchema,
        folderId: {
            ...ApIdSchema,
            nullable: true,
        },
        fileId: {
            ...ApIdSchema,
            nullable: true,
        },
        fileName: {
            type: String,
            nullable: false,
        },
        fileSize: {
            type: Number,
            nullable: false,
        },
        mimeType: {
            type: String,
            nullable: false,
        },
        status: {
            type: String,
            nullable: false,
            default: '\'PENDING\'',
        },
        chunkCount: {
            type: Number,
            nullable: false,
            default: 0,
        },
        errorMessage: {
            type: String,
            nullable: true,
        },
        sourceId: {
            ...ApIdSchema,
            nullable: true,
        },
        sourceExternalId: {
            type: String,
            nullable: true,
        },
        addedByUserId: {
            type: String,
            nullable: true,
        },
        addedByName: {
            type: String,
            nullable: true,
        },
        // ─── Governance ──────────────────────────────────────────────
        // The document is the ACL anchor: derived artifacts resolve visibility
        // by joining back here rather than caching a copy of the decision.
        // See docs/enterprise-document-ingestion.md.
        sensitivity: {
            type: String,
            nullable: false,
            default: `'${DocumentSensitivity.INTERNAL}'`,
        },
        // Detector evidence, kept separate from `sensitivity` so a classifier
        // can never silently downgrade an admin's classification.
        sensitiveFlags: {
            type: 'jsonb',
            nullable: true,
        },
        // Null is read as fail-closed by the retrieval predicate, not as open.
        accessPolicy: {
            type: 'jsonb',
            nullable: true,
        },
        authority: {
            type: Number,
            nullable: false,
            default: DocumentAuthority.STANDARD,
        },
        // Soft delete: deletion propagation from a source system must cascade
        // visibility to derived artifacts without destroying the audit trail.
        deletedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        aclSyncedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_kb_document_knowledge_base_id',
            columns: ['knowledgeBaseId'],
        },
        {
            name: 'idx_kb_document_project_id',
            columns: ['projectId'],
        },
        {
            name: 'idx_kb_document_folder_id',
            columns: ['folderId'],
        },
        {
            name: 'idx_kb_document_sensitivity',
            columns: ['knowledgeBaseId', 'sensitivity'],
        },
    ],
    relations: {
        knowledgeBaseId: {
            type: 'many-to-one',
            target: 'knowledge_base',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'knowledgeBaseId',
                referencedColumnName: 'id',
            },
        },
        fileId: {
            type: 'many-to-one',
            target: 'file',
            onDelete: 'SET NULL',
            joinColumn: {
                name: 'fileId',
                referencedColumnName: 'id',
            },
        },
    },
})
