import { MeshKey, Project } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

type MeshKeySchema = MeshKey & {
    project: Project
    // Never projected into the API type — the plaintext is shown once, at
    // creation, and only this SHA-256 hash is persisted.
    hashedValue: string
}

export const MeshKeyEntity = new EntitySchema<MeshKeySchema>({
    name: 'mesh_key',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        displayName: {
            type: String,
            nullable: false,
        },
        prefix: {
            type: String,
            nullable: false,
        },
        hashedValue: {
            type: String,
            nullable: false,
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
            name: 'mesh_key_project_id',
            columns: ['projectId'],
            unique: false,
        },
        {
            // The Router resolves a presented key by hash on every call.
            name: 'mesh_key_hashed_value',
            columns: ['hashedValue'],
            unique: true,
        },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'projectId',
                referencedColumnName: 'id',
            },
        },
    },
})
