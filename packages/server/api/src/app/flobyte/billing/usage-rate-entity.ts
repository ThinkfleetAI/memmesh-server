import { EntitySchema } from 'typeorm'
import { BaseColumnSchemaPart } from '../../database/database-common'

export type UsageRateSchema = {
    id: string
    created: string
    updated: string
    category: string
    subcategory: string
    unitType: string
    rateCentsPerUnit: number
    displayName: string
    description: string | null
    isActive: boolean
}

export const UsageRateEntity = new EntitySchema<UsageRateSchema>({
    name: 'usage_rate',
    columns: {
        ...BaseColumnSchemaPart,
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
        unitType: {
            type: String,
            length: 32,
            nullable: false,
        },
        rateCentsPerUnit: {
            type: 'real',
            nullable: false,
        },
        displayName: {
            type: String,
            nullable: false,
        },
        description: {
            type: 'text',
            nullable: true,
        },
        isActive: {
            type: Boolean,
            nullable: false,
            default: true,
        },
    },
    indices: [
        {
            name: 'idx_usage_rate_category_subcategory',
            columns: ['category', 'subcategory'],
            unique: true,
        },
    ],
})
