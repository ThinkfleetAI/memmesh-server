import { OAuthClient, Platform } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

type OAuthClientSchema = OAuthClient & {
    platform: Platform
    // Never projected into the API type. MANAGED clients show their secret once
    // at creation/rotation; only this SHA-256 hash is persisted. DYNAMIC clients
    // are public and carry no secret at all, so this is nullable.
    hashedSecret: string | null
}

export const OAuthClientEntity = new EntitySchema<OAuthClientSchema>({
    name: 'oauth_client',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: ApIdSchema,
        clientId: {
            type: String,
            nullable: false,
        },
        displayName: {
            type: String,
            nullable: false,
        },
        // Exact-match allowlist checked on every /authorize. Stored as JSON
        // because a client legitimately has several (web + desktop callbacks).
        redirectUris: {
            type: 'jsonb',
            nullable: false,
        },
        origin: {
            type: String,
            nullable: false,
        },
        hashedSecret: {
            type: String,
            nullable: true,
        },
        secretPrefix: {
            type: String,
            nullable: true,
        },
        secretRotatedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        lastUsedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        revoked: {
            type: Boolean,
            nullable: false,
            default: false,
        },
    },
    indices: [
        {
            name: 'oauth_client_platform_id',
            columns: ['platformId'],
            unique: false,
        },
        {
            // Resolved by clientId on every authorize and token call.
            name: 'oauth_client_client_id',
            columns: ['clientId'],
            unique: true,
        },
    ],
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'platformId',
                referencedColumnName: 'id',
            },
        },
    },
})
