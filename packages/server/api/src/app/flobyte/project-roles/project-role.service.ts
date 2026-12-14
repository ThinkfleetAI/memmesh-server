import {
    ActivepiecesError,
    apId,
    ApId,
    CreateProjectRoleRequestBody,
    ErrorCode,
    isNil,
    ProjectRole,
    RoleType,
    SeekPage,
    spreadIfDefined,
    DefaultProjectRole,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { Brackets, Equal } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { FloByteProjectRoleEntity } from './project-role.entity'

export const floByteProjectRoleRepo = repoFactory<ProjectRole>(FloByteProjectRoleEntity)

type SimpleProjectMember = {
    id: string
    created: string
    updated: string
    platformId: string
    userId: string
    projectId: string
    projectRoleId: string
}

export const floByteProjectRoleService = {
    async getOneOrThrowById({ id }: { id: ApId }): Promise<ProjectRole> {
        const projectRole = await floByteProjectRoleRepo().findOneBy({ id })
        if (isNil(projectRole)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'project_role', entityId: id, message: 'Project Role by id not found' },
            })
        }
        return projectRole
    },

    async getOne({ name, platformId }: { name: string; platformId: string }): Promise<ProjectRole | null> {
        return floByteProjectRoleRepo().createQueryBuilder('projectRole')
            .where('LOWER(projectRole.name) = LOWER(:name)', { name })
            .andWhere(new Brackets(qb => qb.where({ platformId }).orWhere({ type: RoleType.DEFAULT })))
            .getOne()
    },

    async getOneOrThrow({ name, platformId }: { name: string; platformId: string }): Promise<ProjectRole> {
        const projectRole = await this.getOne({ name, platformId })
        if (isNil(projectRole)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'project_role', entityId: name, message: 'Project Role not found' },
            })
        }
        return projectRole
    },

    async list({ platformId }: { platformId: string }): Promise<SeekPage<ProjectRole>> {
        const projectRoles = await floByteProjectRoleRepo().find({
            where: [
                { platformId: Equal(platformId) },
                { type: RoleType.DEFAULT },
            ],
            order: { created: 'ASC' },
        })

        const dataSource = floByteProjectRoleRepo().manager.connection
        const data = await Promise.all(projectRoles.map(async (projectRole) => {
            const userCount = await dataSource.getRepository('project_member').countBy({
                platformId,
                projectRoleId: projectRole.id,
            })
            return { ...projectRole, userCount }
        }))

        return { data, next: null, previous: null }
    },

    async create(platformId: string, params: CreateProjectRoleRequestBody): Promise<ProjectRole> {
        const existing = await this.getOne({ name: params.name, platformId })
        if (existing) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `Project role with name '${params.name}' already exists` },
            })
        }
        return floByteProjectRoleRepo().save({
            id: apId(),
            platformId,
            name: params.name,
            permissions: params.permissions,
            type: RoleType.CUSTOM,
            monthlyAiBudgetCents: params.monthlyAiBudgetCents ?? undefined,
        })
    },

    async update({ id, platformId, name, permissions, monthlyAiBudgetCents }: {
        id: ApId
        platformId: string
        name: string | undefined
        permissions: string[] | undefined
        monthlyAiBudgetCents: number | null | undefined
    }): Promise<ProjectRole> {
        await floByteProjectRoleRepo().update(
            { id, platformId },
            {
                ...spreadIfDefined('name', name),
                ...spreadIfDefined('permissions', permissions),
                ...spreadIfDefined('monthlyAiBudgetCents', monthlyAiBudgetCents),
            },
        )
        return floByteProjectRoleRepo().findOneByOrFail({ id, platformId })
    },

    async delete({ name, platformId }: { name: string; platformId: string }): Promise<void> {
        await floByteProjectRoleRepo().delete({ name, platformId })
    },

    async listProjectMembers({ roleId, platformId, log }: {
        roleId: string
        platformId: string
        log: FastifyBaseLogger
    }): Promise<SeekPage<SimpleProjectMember>> {
        const dataSource = floByteProjectRoleRepo().manager.connection
        const data = await dataSource.getRepository('project_member').findBy({
            projectRoleId: roleId,
            platformId,
        }) as SimpleProjectMember[]
        return { data, next: null, previous: null }
    },
}

export async function initializeDefaultProjectRoles(log: FastifyBaseLogger): Promise<void> {
    const defaults = [
        { name: DefaultProjectRole.ADMIN, permissions: ['READ_FLOW', 'WRITE_FLOW', 'READ_APP_CONNECTION', 'WRITE_APP_CONNECTION', 'READ_RUN', 'WRITE_RUN', 'READ_PROJECT_MEMBER', 'WRITE_PROJECT_MEMBER', 'READ_FOLDER', 'WRITE_FOLDER', 'WRITE_ALERT', 'READ_ALERT', 'READ_MCP', 'WRITE_MCP', 'WRITE_PROJECT', 'READ_PROJECT', 'WRITE_INVITATION', 'READ_INVITATION', 'UPDATE_FLOW_STATUS', 'WRITE_PROJECT_RELEASE', 'READ_PROJECT_RELEASE', 'READ_TODOS', 'WRITE_TODOS', 'READ_TABLE', 'WRITE_TABLE'] },
        { name: DefaultProjectRole.EDITOR, permissions: ['READ_FLOW', 'WRITE_FLOW', 'READ_APP_CONNECTION', 'WRITE_APP_CONNECTION', 'READ_RUN', 'WRITE_RUN', 'READ_FOLDER', 'WRITE_FOLDER', 'WRITE_ALERT', 'READ_ALERT', 'READ_MCP', 'WRITE_MCP', 'READ_PROJECT', 'WRITE_INVITATION', 'READ_INVITATION', 'UPDATE_FLOW_STATUS', 'WRITE_PROJECT_RELEASE', 'READ_PROJECT_RELEASE', 'READ_TODOS', 'WRITE_TODOS', 'READ_TABLE', 'WRITE_TABLE'] },
        { name: DefaultProjectRole.VIEWER, permissions: ['READ_FLOW', 'READ_APP_CONNECTION', 'READ_RUN', 'READ_FOLDER', 'READ_ALERT', 'READ_MCP', 'READ_PROJECT', 'READ_PROJECT_MEMBER', 'READ_INVITATION', 'READ_PROJECT_RELEASE', 'READ_TODOS', 'READ_TABLE'] },
    ]

    for (const role of defaults) {
        const existing = await floByteProjectRoleRepo().findOneBy({ name: role.name, type: RoleType.DEFAULT })
        if (isNil(existing)) {
            log.info(`Seeding default project role: ${role.name}`)
            await floByteProjectRoleRepo().save({
                id: apId(),
                name: role.name,
                permissions: role.permissions,
                platformId: undefined,
                type: RoleType.DEFAULT,
            })
        }
    }
}
