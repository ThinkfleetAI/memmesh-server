import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { Chatbot, ClawdbotMemoryItem, MemoryScope, MemoryStatus } from '@activepieces/shared'

type MemoryItemSchema = ClawdbotMemoryItem & {
    embedding: string | null
    chatbot?: Chatbot
}

export const AgentMemoryItemEntity = new EntitySchema<MemoryItemSchema>({
    name: 'clawdbot_memory_item',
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
        // Divides published-brain content from ordinary working memory.
        brainId: {
            ...ApIdSchema,
            nullable: true,
        },
        // Row-level read access. NULL means unrestricted — readable by anyone
        // who can read the project — which is what every pre-existing row is,
        // so the column narrows access only where somebody deliberately tags.
        // See `memory-audience.ts` for the predicate and why NULL is the default.
        audience: {
            type: 'text',
            array: true,
            nullable: true,
        },
        locationId: {
            ...ApIdSchema,
            nullable: true,
        },
        chatbotId: {
            ...ApIdSchema,
            nullable: true,
        },
        type: {
            type: String,
            nullable: false,
        },
        content: {
            type: 'text',
            nullable: false,
        },
        category: {
            type: String,
            nullable: true,
        },
        importance: {
            type: 'real',
            nullable: false,
            default: 5.0,
        },
        source: {
            type: String,
            nullable: true,
        },
        sessionKey: {
            type: String,
            nullable: true,
        },
        chatIdentityId: {
            ...ApIdSchema,
            nullable: true,
        },
        metadata: {
            type: 'jsonb',
            nullable: true,
        },
        embedding: {
            type: 'text',
            nullable: true,
        },
        // Hierarchical memory fields
        scope: {
            type: String,
            nullable: false,
            default: `'${MemoryScope.PROJECT}'`,
        },
        status: {
            type: String,
            nullable: false,
            default: `'${MemoryStatus.CONFIRMED}'`,
        },
        confidence: {
            type: 'real',
            nullable: false,
            default: 1.0,
        },
        impact: {
            type: String,
            nullable: true,
        },
        supersededById: {
            ...ApIdSchema,
            nullable: true,
        },
        confirmedByUserId: {
            ...ApIdSchema,
            nullable: true,
        },
        confirmedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        // Human feedback counters, both read by the retrieval scorer's trust
        // term (computeTrust). Kept as counters rather than a stored score so
        // the trust curve can be retuned without a backfill.
        negativeRatingCount: {
            type: Number,
            nullable: false,
            default: 0,
        },
        positiveRatingCount: {
            type: Number,
            nullable: false,
            default: 0,
        },
        validFrom: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        validTo: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        learnedAt: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        lastAccessedAt: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        // Hebbian reinforcement counter — incremented on every recall in
        // the same path that bumps lastAccessedAt. Feeds the saturating
        // reinforcement term in the unified retrieval scorer.
        accessCount: {
            type: Number,
            nullable: false,
            default: 0,
        },
        // Lifecycle — see memory-archival-policy.ts. Null means active; every
        // retrieval arm filters on `archivedAt IS NULL`.
        archivedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        // Exempts a memory from AUTOMATED archival. A human can still archive
        // a pinned memory explicitly.
        pinned: {
            type: Boolean,
            nullable: false,
            default: false,
        },
        extractionContentHash: {
            type: 'varchar',
            length: 64,
            nullable: true,
        },
        lastExtractionAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_memory_item_platform_id',
            columns: ['platformId'],
        },
        {
            name: 'idx_memory_item_project_id',
            columns: ['projectId'],
        },
        {
            name: 'idx_memory_item_project_type',
            columns: ['projectId', 'type'],
        },
        {
            name: 'idx_memory_item_project_chatbot',
            columns: ['projectId', 'chatbotId'],
        },
        {
            name: 'idx_memory_item_chat_identity',
            columns: ['projectId', 'chatIdentityId'],
        },
        {
            name: 'idx_memory_item_scope_status',
            columns: ['platformId', 'scope', 'status'],
        },
        {
            name: 'idx_memory_item_platform_scope',
            columns: ['platformId', 'projectId', 'scope'],
        },
        {
            name: 'idx_memory_item_location',
            columns: ['locationId'],
        },
        {
            name: 'idx_memory_item_validity',
            columns: ['platformId', 'validFrom', 'validTo'],
        },
        {
            name: 'idx_memory_item_learned_at',
            columns: ['platformId', 'learnedAt'],
        },
        {
            name: 'idx_memory_item_last_accessed',
            columns: ['platformId', 'lastAccessedAt'],
        },
    ],
    relations: {},
})
