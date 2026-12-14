import { AgentAlert } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

type AgentAlertSchema = AgentAlert

export const AgentAlertEntity = new EntitySchema<AgentAlertSchema>({
    name: 'agent_alert',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        platformId: {
            type: String,
            nullable: false,
        },
        chatbotId: {
            ...ApIdSchema,
            nullable: true,
        },
        severity: {
            type: String,
            nullable: false,
        },
        status: {
            type: String,
            nullable: false,
            default: "'ACTIVE'",
        },
        title: {
            type: String,
            nullable: false,
        },
        description: {
            type: 'text',
            nullable: false,
        },
        metricType: {
            type: String,
            nullable: true,
        },
        threshold: {
            type: 'float',
            nullable: true,
        },
        currentValue: {
            type: 'float',
            nullable: true,
        },
        resolvedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        acknowledgedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_agent_alert_project_status',
            columns: ['projectId', 'status'],
        },
    ],
})
