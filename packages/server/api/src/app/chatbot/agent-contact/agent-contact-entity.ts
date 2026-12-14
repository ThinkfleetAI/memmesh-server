import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { Chatbot, ClawdbotContact } from '@activepieces/shared'

type ClawdbotContactWithRelations = ClawdbotContact & {
    chatbot?: Chatbot
}

export const AgentContactEntity = new EntitySchema<ClawdbotContactWithRelations>({
    name: 'clawdbot_contact',
    columns: {
        ...BaseColumnSchemaPart,
        chatbotId: ApIdSchema,
        projectId: ApIdSchema,
        name: {
            type: String,
            nullable: false,
        },
        phone: {
            type: String,
            nullable: true,
        },
        email: {
            type: String,
            nullable: true,
        },
        relationship: {
            type: String,
            nullable: true,
        },
        isEmergency: {
            type: Boolean,
            nullable: false,
            default: false,
        },
        priority: {
            type: Number,
            nullable: false,
            default: 0,
        },
        notes: {
            type: 'text',
            nullable: true,
        },
        metadata: {
            type: 'jsonb',
            nullable: true,
        },
        externalIds: {
            type: 'jsonb',
            nullable: true,
        },
        tags: {
            type: 'jsonb',
            nullable: false,
            default: '[]',
        },
        segment: {
            type: String,
            length: 50,
            nullable: true,
        },
        lifetimeValue: {
            type: 'decimal',
            precision: 12,
            scale: 2,
            nullable: true,
        },
        lastInteractionAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        chatIdentityId: {
            ...ApIdSchema,
            nullable: true,
        },
        birthday: {
            type: 'date',
            nullable: true,
        },
        customerSince: {
            type: 'date',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_contact_chatbot_id',
            columns: ['chatbotId'],
        },
        {
            name: 'idx_contact_project_id',
            columns: ['projectId'],
        },
        {
            name: 'idx_contact_segment',
            columns: ['chatbotId', 'segment'],
        },
        {
            name: 'idx_contact_chat_identity',
            columns: ['chatIdentityId'],
        },
    ],
    relations: {},
})
