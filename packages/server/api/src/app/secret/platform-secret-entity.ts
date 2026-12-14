import { PlatformSecret, SecretRef } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'
import { EncryptedObject } from '../helper/encryption'

// The stored row extends the public metadata with the write-only secret material.
// `ciphertext` and `externalRef` are NEVER serialized to a client.
type PlatformSecretSchema = PlatformSecret & {
    ciphertext: EncryptedObject | null
    externalRef: SecretRef | null
}

export const PlatformSecretEntity = new EntitySchema<PlatformSecretSchema>({
    name: 'platform_secret',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: ApIdSchema,
        projectId: { type: String, nullable: true },
        name: { type: String, nullable: false },
        secretType: { type: String, nullable: false },
        provider: { type: String, nullable: false, default: 'internal' },
        ownerId: { ...ApIdSchema, nullable: true },
        ciphertext: { type: 'jsonb', nullable: true },
        externalRef: { type: 'jsonb', nullable: true },
    },
    indices: [
        {
            name: 'idx_platform_secret_scope',
            columns: ['platformId', 'projectId'],
        },
    ],
})
