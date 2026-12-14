import { ApiKey, ApiKeyStatus } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type FloByteApiKeySchema = ApiKey & {
    status: ApiKeyStatus
}

export const FloByteApiKeyEntity = new EntitySchema<FloByteApiKeySchema>({
    name: 'flobyte_api_key',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        displayName: {
            type: String,
            nullable: false,
        },
        hashedValue: {
            type: String,
            nullable: false,
        },
        truncatedValue: {
            type: String,
            nullable: false,
        },
        lastUsedAt: {
            type: String,
            nullable: true,
        },
        createdByUserId: {
            ...ApIdSchema,
            nullable: true,
        },
        permissions: {
            type: 'simple-json',
            nullable: true,
        },
        projectIds: {
            type: 'simple-json',
            nullable: true,
        },
        // ── Unified API key extensions (one key = one optional location) ─
        locationId: {
            ...ApIdSchema,
            nullable: true,
        },
        rateLimitPerMinute: {
            type: Number,
            nullable: true,
        },
        expiresAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        status: {
            type: String,
            length: 16,
            nullable: false,
            default: '\'active\'',
        },
        revokedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        revokedByUserId: {
            ...ApIdSchema,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_flobyte_api_key_platform_id',
            columns: ['platformId'],
        },
        {
            name: 'idx_flobyte_api_key_hashed_value',
            columns: ['hashedValue'],
            unique: true,
        },
        {
            name: 'idx_flobyte_api_key_location',
            columns: ['locationId'],
        },
        {
            name: 'idx_flobyte_api_key_platform_status',
            columns: ['platformId', 'status'],
        },
    ],
})
