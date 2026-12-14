import { Project, ScheduledTask } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

type ScheduledTaskWithRelations = ScheduledTask & {
    project: Project
}

export const ScheduledTaskEntity = new EntitySchema<ScheduledTaskWithRelations>({
    name: 'scheduled_task',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: {
            ...ApIdSchema,
            nullable: false,
        },
        chatbotId: {
            ...ApIdSchema,
            nullable: true,
        },
        personaId: {
            ...ApIdSchema,
            nullable: true,
        },
        name: {
            type: String,
            nullable: false,
        },
        description: {
            type: 'text',
            nullable: true,
        },
        taskPrompt: {
            type: 'text',
            nullable: false,
        },
        cronExpression: {
            type: String,
            length: 100,
            nullable: false,
        },
        timezone: {
            type: String,
            length: 100,
            nullable: true,
            default: null,
        },
        enabled: {
            type: Boolean,
            nullable: false,
            default: true,
        },
        lastRunAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        nextRunAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        createdById: {
            ...ApIdSchema,
            nullable: true,
        },
        isSystem: {
            type: Boolean,
            nullable: false,
            default: false,
        },
        systemAction: {
            type: String,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_scheduled_task_project_id',
            columns: ['projectId'],
        },
        {
            name: 'idx_scheduled_task_enabled',
            columns: ['enabled'],
        },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'projectId',
                referencedColumnName: 'id',
            },
        },
    },
})
