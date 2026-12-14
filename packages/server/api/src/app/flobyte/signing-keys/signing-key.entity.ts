import { SigningKey } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type FloByteSigningKeySchema = SigningKey

export const FloByteSigningKeyEntity = new EntitySchema<FloByteSigningKeySchema>({
    name: 'flobyte_signing_key',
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
        publicKey: {
            type: String,
            nullable: false,
        },
        algorithm: {
            type: String,
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_flobyte_signing_key_platform_id',
            columns: ['platformId'],
        },
    ],
})
