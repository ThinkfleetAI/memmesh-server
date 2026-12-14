import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export type UsageRecordSchema = {
    id: string
    created: string
    updated: string
    platformId: string
    projectId: string | null
    chatbotId: string | null
    positionId: string | null
    conversationId: string | null
    category: string
    subcategory: string
    units: number
    unitType: string
    costCents: number
    providerCostCents: number | null
    provider: string
    metadata: Record<string, unknown> | null
}

export const UsageRecordEntity = new EntitySchema<UsageRecordSchema>({
    name: 'usage_record',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        projectId: {
            ...ApIdSchema,
            nullable: true,
        },
        chatbotId: {
            ...ApIdSchema,
            nullable: true,
        },
        positionId: {
            ...ApIdSchema,
            nullable: true,
        },
        conversationId: {
            ...ApIdSchema,
            nullable: true,
        },
        category: {
            type: String,
            length: 32,
            nullable: false,
        },
        subcategory: {
            type: String,
            length: 128,
            nullable: false,
        },
        units: {
            type: 'real',
            nullable: false,
            default: 0,
        },
        unitType: {
            type: String,
            length: 32,
            nullable: false,
        },
        costCents: {
            type: Number,
            nullable: false,
            default: 0,
        },
        providerCostCents: {
            type: Number,
            nullable: true,
        },
        provider: {
            type: String,
            length: 64,
            nullable: false,
        },
        metadata: {
            type: 'jsonb',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_usage_record_platform_created',
            columns: ['platformId', 'created'],
        },
        {
            name: 'idx_usage_record_chatbot_created',
            columns: ['chatbotId', 'created'],
        },
        {
            name: 'idx_usage_record_project_category',
            columns: ['projectId', 'category', 'created'],
        },
    ],
})
