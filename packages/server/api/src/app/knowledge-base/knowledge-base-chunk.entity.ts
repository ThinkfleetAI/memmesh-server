import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

export type KnowledgeBaseChunkSchema = {
    id: string
    created: string
    updated: string
    knowledgeBaseId: string
    documentId: string
    projectId: string
    content: string
    chunkIndex: number
    tokenCount: number | null
    embedding: string | null
}

export const KnowledgeBaseChunkEntity = new EntitySchema<KnowledgeBaseChunkSchema>({
    name: 'knowledge_base_chunk',
    columns: {
        ...BaseColumnSchemaPart,
        knowledgeBaseId: ApIdSchema,
        documentId: ApIdSchema,
        projectId: ApIdSchema,
        content: {
            type: 'text',
            nullable: false,
        },
        chunkIndex: {
            type: Number,
            nullable: false,
        },
        tokenCount: {
            type: Number,
            nullable: true,
        },
        embedding: {
            type: 'text',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_kb_chunk_document_id',
            columns: ['documentId'],
        },
        {
            name: 'idx_kb_chunk_knowledge_base_id',
            columns: ['knowledgeBaseId'],
        },
        {
            name: 'idx_kb_chunk_project_id',
            columns: ['projectId'],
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
        documentId: {
            type: 'many-to-one',
            target: 'knowledge_base_document',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'documentId',
                referencedColumnName: 'id',
            },
        },
    },
})
