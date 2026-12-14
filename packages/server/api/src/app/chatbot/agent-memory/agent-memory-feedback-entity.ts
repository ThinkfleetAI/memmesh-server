import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { ClawdbotMemoryItem, MemoryFeedback } from '@activepieces/shared'

type MemoryFeedbackSchema = MemoryFeedback & {
    memory?: ClawdbotMemoryItem
}

export const AgentMemoryFeedbackEntity = new EntitySchema<MemoryFeedbackSchema>({
    name: 'agent_memory_feedback',
    columns: {
        ...BaseColumnSchemaPart,
        memoryId: {
            ...ApIdSchema,
            nullable: false,
        },
        responseId: {
            type: String,
            nullable: true,
        },
        rating: {
            type: String,
            nullable: false,
        },
        comment: {
            type: 'text',
            nullable: true,
        },
        createdByUserId: {
            ...ApIdSchema,
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_memory_feedback_memory_id',
            columns: ['memoryId'],
        },
        {
            name: 'idx_memory_feedback_user_id',
            columns: ['createdByUserId'],
        },
    ],
    relations: {
        memory: {
            type: 'many-to-one',
            target: 'clawdbot_memory_item',
            nullable: false,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'memoryId',
                referencedColumnName: 'id',
            },
        },
    },
})
