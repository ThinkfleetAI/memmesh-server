import { Provider } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { BaseColumnSchemaPart, JSONB_COLUMN_TYPE } from '../database/database-common'

type ProviderSchema = Provider

export const ProviderEntity = new EntitySchema<ProviderSchema>({
    name: 'provider',
    columns: {
        ...BaseColumnSchemaPart,
        slug: {
            type: String,
            length: 255,
            unique: true,
        },
        displayName: {
            type: String,
            length: 255,
        },
        authMode: {
            type: String,
            length: 50,
        },
        authorizationUrl: {
            type: 'text',
            nullable: true,
        },
        tokenUrl: {
            type: 'text',
            nullable: true,
        },
        refreshUrl: {
            type: 'text',
            nullable: true,
        },
        defaultScopes: {
            type: String,
            array: true,
            nullable: true,
        },
        scopeSeparator: {
            type: String,
            length: 10,
            nullable: true,
            default: ' ',
        },
        authorizationParams: {
            type: JSONB_COLUMN_TYPE,
            nullable: true,
        },
        tokenParams: {
            type: JSONB_COLUMN_TYPE,
            nullable: true,
        },
        proxyBaseUrl: {
            type: 'text',
            nullable: true,
        },
        proxyConfig: {
            type: JSONB_COLUMN_TYPE,
            nullable: true,
        },
        connectionConfigFields: {
            type: JSONB_COLUMN_TYPE,
            nullable: true,
        },
        categories: {
            type: String,
            array: true,
            nullable: true,
        },
        disablePkce: {
            type: Boolean,
            nullable: true,
            default: false,
        },
        authorizationMethod: {
            type: String,
            length: 20,
            nullable: true,
            default: 'body',
        },
        bodyFormat: {
            type: String,
            length: 10,
            nullable: true,
            default: 'form',
        },
        tokenResponseMetadata: {
            type: String,
            array: true,
            nullable: true,
        },
        alternateAccessTokenResponsePath: {
            type: String,
            length: 255,
            nullable: true,
        },
        docs: {
            type: 'text',
            nullable: true,
        },
        logoUrl: {
            type: 'text',
            nullable: true,
        },
        nativeOAuthEnabled: {
            type: Boolean,
            nullable: false,
            default: false,
        },
        revokeUrl: {
            type: 'text',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_provider_slug',
            columns: ['slug'],
            unique: true,
        },
        {
            name: 'idx_provider_auth_mode',
            columns: ['authMode'],
        },
    ],
})
