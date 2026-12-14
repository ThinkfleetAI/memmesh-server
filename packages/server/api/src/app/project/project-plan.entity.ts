import { EntitySchema } from 'typeorm'
import { Project, ProjectPlan } from '@activepieces/shared'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

export type ProjectPlanSchema = ProjectPlan & { project: Project }

/**
 * Per-project plan controlling which pieces are available.
 */
export const ProjectPlanEntity = new EntitySchema<ProjectPlanSchema>({
    name: 'project_plan',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        name: { type: String },
        piecesFilterType: { type: String },
        pieces: { type: String, array: true, nullable: false },
        locked: { type: Boolean, default: false },
    },
    relations: {
        project: {
            type: 'one-to-one',
            target: 'project',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'projectId',
                referencedColumnName: 'id',
                foreignKeyConstraintName: 'fk_project_plan_project_id',
            },
        },
    },
    indices: [
        {
            name: 'idx_plan_project_id',
            columns: ['projectId'],
            unique: true,
        },
    ],
})
