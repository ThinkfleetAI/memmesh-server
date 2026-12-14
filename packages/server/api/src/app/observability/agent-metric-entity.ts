import { AgentMetric } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

type AgentMetricSchema = AgentMetric

export const AgentMetricEntity = new EntitySchema<AgentMetricSchema>({
    name: 'agent_metric',
    columns: {
        ...BaseColumnSchemaPart,
        chatbotId: {
            ...ApIdSchema,
            nullable: true,
        },
        projectId: ApIdSchema,
        platformId: {
            type: String,
            nullable: false,
        },
        metricType: {
            type: String,
            nullable: false,
        },
        period: {
            type: String,
            nullable: false,
        },
        periodStart: {
            type: String,
            nullable: false,
        },
        value: {
            type: 'float',
            nullable: false,
            default: 0,
        },
        metadata: {
            type: 'jsonb',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_agent_metric_unique',
            columns: ['chatbotId', 'metricType', 'period', 'periodStart'],
            unique: true,
        },
        {
            name: 'idx_agent_metric_project',
            columns: ['projectId', 'metricType', 'period'],
        },
    ],
})
