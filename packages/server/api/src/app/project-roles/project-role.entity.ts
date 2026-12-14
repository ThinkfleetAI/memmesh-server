import { EntitySchema } from 'typeorm'
import { PlatformId, ProjectMember, ProjectRole } from '@activepieces/shared'
import { BaseColumnSchemaPart } from '../database/database-common'

export type ProjectRoleSchema = ProjectRole & {
    name: string
    permissions: string[]
    platformId: PlatformId
    projectMembers: ProjectMember[]
}

/**
 * Defines named roles with permission sets that can be assigned to project members.
 */
export const ProjectRoleEntity = new EntitySchema<ProjectRoleSchema>({
    name: 'project_role',
    columns: {
        ...BaseColumnSchemaPart,
        name: { type: String, nullable: false },
        type: { type: String, nullable: false },
        permissions: { type: String, array: true, nullable: false },
        monthlyAiBudgetCents: { type: Number, nullable: true },
        platformId: { type: String, nullable: true },
    },
})
