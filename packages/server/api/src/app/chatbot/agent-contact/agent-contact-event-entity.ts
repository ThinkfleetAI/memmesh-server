import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'
import { ClawdbotContact, ClawdbotContactEvent } from '@activepieces/shared'

type ClawdbotContactEventWithRelations = ClawdbotContactEvent & {
    contact?: ClawdbotContact
}

export const AgentContactEventEntity = new EntitySchema<ClawdbotContactEventWithRelations>({
    name: 'clawdbot_contact_event',
    columns: {
        ...BaseColumnSchemaPart,
        contactId: ApIdSchema,
        projectId: ApIdSchema,
        chatbotId: {
            ...ApIdSchema,
            nullable: true,
        },
        eventType: {
            type: String,
            length: 64,
            nullable: false,
        },
        title: {
            type: String,
            length: 500,
            nullable: false,
        },
        description: {
            type: 'text',
            nullable: true,
        },
        eventData: {
            type: 'jsonb',
            nullable: true,
        },
        occurredAt: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        source: {
            type: String,
            length: 100,
            nullable: true,
        },
        engagementRuleId: {
            ...ApIdSchema,
            nullable: true,
        },
        engagementExecutionId: {
            ...ApIdSchema,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_contact_event_contact',
            columns: ['contactId'],
        },
        {
            name: 'idx_contact_event_project',
            columns: ['projectId'],
        },
        {
            name: 'idx_contact_event_type',
            columns: ['contactId', 'eventType'],
        },
        {
            name: 'idx_contact_event_occurred',
            columns: ['contactId', 'occurredAt'],
        },
    ],
    relations: {
        contact: {
            type: 'many-to-one',
            target: 'clawdbot_contact',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'contactId',
                referencedColumnName: 'id',
            },
        },
    },
})
