import { EntitySchema } from 'typeorm'
import { AgentMemoryBlock } from '@activepieces/shared'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const AgentMemoryBlockEntity = new EntitySchema<AgentMemoryBlock>({
    name: 'agent_memory_block',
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
        locationId: {
            ...ApIdSchema,
            nullable: true,
        },
        chatbotId: {
            ...ApIdSchema,
            nullable: true,
        },
        chatIdentityId: {
            ...ApIdSchema,
            nullable: true,
        },
        sessionKey: {
            type: String,
            nullable: true,
        },
        scope: {
            type: String,
            nullable: false,
        },
        label: {
            type: String,
            length: 128,
            nullable: false,
        },
        value: {
            type: 'text',
            nullable: false,
        },
        sizeLimitTokens: {
            type: Number,
            nullable: false,
            default: 1000,
        },
        importance: {
            type: 'real',
            nullable: false,
            default: 0.5,
        },
        lastEditedBy: {
            type: String,
            nullable: true,
        },
        lastEditedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        version: {
            type: Number,
            nullable: false,
            default: 1,
        },
    },
    indices: [
        {
            name: 'idx_memory_block_platform_scope',
            columns: ['platformId', 'scope'],
        },
        {
            name: 'idx_memory_block_project',
            columns: ['projectId'],
        },
        {
            name: 'idx_memory_block_location',
            columns: ['locationId'],
        },
        {
            name: 'idx_memory_block_chatbot',
            columns: ['chatbotId'],
        },
        {
            name: 'idx_memory_block_chat_identity',
            columns: ['chatIdentityId'],
        },
    ],
})
