import { KnowledgeBase } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

export type KnowledgeBaseSchema = KnowledgeBase

export const KnowledgeBaseEntity = new EntitySchema<KnowledgeBaseSchema>({
    name: 'knowledge_base',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        // Nullable: project-level knowledge bases predate brains and keep working.
        brainId: {
            ...ApIdSchema,
            nullable: true,
        },
        name: {
            type: String,
            nullable: false,
        },
        description: {
            type: String,
            nullable: true,
        },
        embeddingProvider: {
            type: String,
            nullable: false,
        },
        embeddingModel: {
            type: String,
            nullable: false,
        },
        embeddingDimension: {
            type: Number,
            nullable: false,
        },
        chunkSize: {
            type: Number,
            nullable: false,
            default: 512,
        },
        chunkOverlap: {
            type: Number,
            nullable: false,
            default: 50,
        },
        documentCount: {
            type: Number,
            nullable: false,
            default: 0,
        },
        chunkCount: {
            type: Number,
            nullable: false,
            default: 0,
        },
    },
    indices: [
        {
            name: 'idx_knowledge_base_project_id',
            columns: ['projectId'],
        },
        {
            name: 'idx_knowledge_base_brain_id',
            columns: ['brainId'],
        },
    ],
    relations: {
        projectId: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'projectId',
                referencedColumnName: 'id',
            },
        },
    },
})
