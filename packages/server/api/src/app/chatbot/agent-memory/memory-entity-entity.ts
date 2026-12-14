import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { MemoryEntity, MemoryScope } from '@activepieces/shared'

type MemoryEntityRow = Omit<MemoryEntity, 'aliases' | 'metadata' | 'validFrom' | 'validTo'> & {
    aliases: string[]
    metadata: Record<string, unknown> | null
    validFrom: Date
    validTo: Date | null
}

/**
 * `memory_entity` — typed canonical entity in the memory knowledge graph.
 * Scoped to the existing hierarchy and tracked bi-temporally
 * (`validFrom`/`validTo` — matching the column naming established for
 * `clawdbot_memory_item` in migration 2460000000000).
 */
export const MemoryEntityEntity = new EntitySchema<MemoryEntityRow>({
    name: 'memory_entity',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: true },
        // Per-brain KG isolation (migration 4340000000000-AddKgBrainId). Entities
        // dedup per project so this is "first-creating brain", not an isolation
        // key — edges carry the enforceable brainId. Nullable.
        brainId: { ...ApIdSchema, nullable: true },
        locationId: { ...ApIdSchema, nullable: true },
        chatbotId: { ...ApIdSchema, nullable: true },
        chatIdentityId: { ...ApIdSchema, nullable: true },
        scope: {
            type: String,
            nullable: false,
            default: `'${MemoryScope.PROJECT}'`,
        },
        type: {
            type: String,
            nullable: false,
        },
        canonicalName: {
            type: String,
            nullable: false,
        },
        aliases: {
            type: String,
            array: true,
            nullable: false,
            default: '{}',
        },
        description: {
            type: 'text',
            nullable: true,
        },
        metadata: {
            type: 'jsonb',
            nullable: true,
        },
        validFrom: {
            type: 'timestamp with time zone',
            nullable: false,
            default: () => 'now()',
        },
        validTo: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        supersededById: {
            ...ApIdSchema,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_memory_entity_scope',
            columns: ['platformId', 'projectId', 'scope'],
        },
        {
            name: 'idx_memory_entity_validity',
            columns: ['platformId', 'validFrom', 'validTo'],
        },
    ],
})
