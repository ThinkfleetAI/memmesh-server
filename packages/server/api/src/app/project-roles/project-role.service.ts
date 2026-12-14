import {
    ActivepiecesError,
    apId,
    ApId,
    CreateProjectRoleRequestBody,
    ErrorCode,
    isNil,
    PlatformId,
    ProjectRole,
    RoleType,
    SeekPage,
    spreadIfDefined,
} from '@activepieces/shared'
import { Brackets, Equal } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { ProjectMemberEntity } from '../project-members/project-member.entity'
import { ProjectRoleEntity } from './project-role.entity'

export const projectRoleRepo = repoFactory(ProjectRoleEntity)
export const projectMemberRepo = repoFactory(ProjectMemberEntity)

function throwRoleNotFound(identifier: string): never {
    throw new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: {
            entityType: 'project_role',
            entityId: identifier,
            message: `No project role matching "${identifier}"`,
        },
    })
}

async function lookupByName(name: string, platformId: PlatformId): Promise<ProjectRole | null> {
    return projectRoleRepo()
        .createQueryBuilder('role')
        .where('LOWER(role.name) = LOWER(:name)', { name })
        .andWhere(
            new Brackets((qb) =>
                qb.where({ platformId }).orWhere({ type: RoleType.DEFAULT }),
            ),
        )
        .getOne()
}

async function countMembersForRole(roleId: string, platformId: PlatformId): Promise<number> {
    return projectMemberRepo().countBy({
        platformId,
        projectRoleId: roleId,
    })
}

export const projectRoleService = {
    async getOneOrThrowById({ id }: { id: ApId }): Promise<ProjectRole> {
        const found = await projectRoleRepo().findOneBy({ id })
        if (isNil(found)) {
            throwRoleNotFound(id)
        }
        return found
    },

    async getOne({ name, platformId }: { name: string; platformId: PlatformId }): Promise<ProjectRole | null> {
        return lookupByName(name, platformId)
    },

    async getOneOrThrow({ name, platformId }: { name: string; platformId: PlatformId }): Promise<ProjectRole> {
        const role = await lookupByName(name, platformId)
        if (isNil(role)) {
            throwRoleNotFound(name)
        }
        return role
    },

    async list({ platformId }: { platformId: PlatformId }): Promise<SeekPage<ProjectRole>> {
        const roles = await projectRoleRepo().find({
            where: [
                { platformId: Equal(platformId) },
                { type: RoleType.DEFAULT },
            ],
            order: { created: 'ASC' },
        })

        const rolesWithCounts = await Promise.all(
            roles.map(async (role) => ({
                ...role,
                userCount: await countMembersForRole(role.id, platformId),
            })),
        )

        return { data: rolesWithCounts, next: null, previous: null }
    },

    async create(platformId: PlatformId, body: CreateProjectRoleRequestBody): Promise<ProjectRole> {
        const duplicate = await lookupByName(body.name, platformId)
        if (!isNil(duplicate)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'project_role',
                    entityId: body.name,
                    message: 'A project role with that name already exists',
                },
            })
        }
        return projectRoleRepo().save({
            id: apId(),
            platformId,
            ...body,
        })
    },

    async update(params: {
        id: ApId
        name: string | undefined
        platformId: PlatformId
        permissions: string[] | undefined
        monthlyAiBudgetCents: number | null | undefined
    }): Promise<ProjectRole> {
        const updates = {
            ...spreadIfDefined('name', params.name),
            ...spreadIfDefined('permissions', params.permissions),
            ...spreadIfDefined('monthlyAiBudgetCents', params.monthlyAiBudgetCents),
        }
        await projectRoleRepo().update(
            { id: params.id, platformId: params.platformId },
            updates,
        )
        return projectRoleRepo().findOneByOrFail({
            id: params.id,
            platformId: params.platformId,
        })
    },

    async delete({ name, platformId }: { name: ApId; platformId: PlatformId }): Promise<void> {
        await projectRoleRepo().delete({ name, platformId })
    },
}
