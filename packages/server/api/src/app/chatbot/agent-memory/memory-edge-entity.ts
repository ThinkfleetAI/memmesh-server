import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { MemoryEdge, MemoryScope } from '@activepieces/shared'

type MemoryEdgeRow = Omit<MemoryEdge, 'metadata' | 'validFrom' | 'validTo' | 'expiredAt'> & {
    metadata: Record<string, unknown> | null
    validFrom: Date
    validTo: Date | null
    expiredAt: Date | null
}

/**
 * `memory_edge` — typed relationship (subject → predicate → object) in the
 * memory knowledge graph. Object is either another entity (`objectId`) OR a
 * literal value (`objectLiteral`), enforced by a CHECK constraint in the
 * migration. Optional `sourceMemoryId` links back to the memory item that
 * gave rise to the edge — provenance the LLM extraction service uses to
 * explain "where did this come from?"
 *
 * Bi-temporal columns `validFrom`/`validTo` match the convention on
 * `clawdbot_memory_item`.
 */
export const MemoryEdgeEntity = new EntitySchema<MemoryEdgeRow>({
    name: 'memory_edge',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { ...ApIdSchema, nullable: false },
        projectId: { ...ApIdSchema, nullable: true },
        // Per-brain KG isolation (migration 4340000000000-AddKgBrainId). Edges are
        // freshly written per brain, so this IS the enforceable isolation key that
        // brain-scoped graph walks filter on. Nullable (legacy edges untagged).
        brainId: { ...ApIdSchema, nullable: true },
        locationId: { ...ApIdSchema, nullable: true },
        chatbotId: { ...ApIdSchema, nullable: true },
        chatIdentityId: { ...ApIdSchema, nullable: true },
        scope: {
            type: String,
            nullable: false,
            default: `'${MemoryScope.PROJECT}'`,
        },
        subjectId: { ...ApIdSchema, nullable: false },
        predicate: {
            type: String,
            nullable: false,
        },
        objectId: { ...ApIdSchema, nullable: true },
        objectLiteral: {
            type: 'text',
            nullable: true,
        },
        weight: {
            type: 'real',
            nullable: false,
            default: 1.0,
        },
        sourceMemoryId: { ...ApIdSchema, nullable: true },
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
        // Transaction-time retirement (bi-temporal): set when a contradicting
        // edge supersedes this one. NULL = current. Distinct from validTo (event
        // time). The "current graph" read filters expiredAt IS NULL.
        expiredAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_memory_edge_subject',
            columns: ['subjectId', 'predicate'],
        },
        {
            name: 'idx_memory_edge_scope',
            columns: ['platformId', 'projectId', 'scope'],
        },
        {
            name: 'idx_memory_edge_predicate',
            columns: ['platformId', 'predicate'],
        },
    ],
})
