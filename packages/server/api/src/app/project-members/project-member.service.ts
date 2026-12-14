import {
    ActivepiecesError,
    apId,
    Cursor,
    DefaultProjectRole,
    ErrorCode,
    isNil,
    PlatformId,
    PlatformRole,
    ProjectId,
    ProjectMember,
    ProjectMemberWithUser,
    ProjectRole,
    SeekPage,
    UserId,
    UserStatus,
} from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { Equal } from 'typeorm'
import { userIdentityService } from '../authentication/user-identity/user-identity-service'
import { repoFactory } from '../core/db/repo-factory'
import { buildPaginator } from '../helper/pagination/build-paginator'
import { paginationHelper } from '../helper/pagination/pagination-utils'
import { projectService } from '../project/project-service'
import { userService } from '../user/user-service'
import { projectRoleService } from '../project-roles/project-role.service'
import { ProjectMemberEntity } from './project-member.entity'

const memberRepo = repoFactory(ProjectMemberEntity)

async function resolveRole(roleName: string, platformId: string): Promise<ProjectRole> {
    return projectRoleService.getOneOrThrow({ name: roleName, platformId })
}

async function hydrateWithUserInfo(
    member: ProjectMember,
    log: FastifyBaseLogger,
): Promise<ProjectMemberWithUser | null> {
    const isSoftDeleted = await projectService.exists({
        projectId: member.projectId,
        isSoftDeleted: true,
    })
    if (isSoftDeleted) {
        return null
    }
    const user = await userService.getOneOrFail({ id: member.userId })
    const identity = await userIdentityService(log).getBasicInformation(user.identityId)
    const role = await projectRoleService.getOneOrThrowById({ id: member.projectRoleId })
    const project = await projectService.getOneOrThrow(member.projectId)

    return {
        ...member,
        projectRole: role,
        project: { id: project.id, displayName: project.displayName },
        user: {
            platformId: user.platformId,
            platformRole: user.platformRole,
            status: user.status,
            externalId: user.externalId,
            email: identity.email,
            id: user.id,
            firstName: identity.firstName,
            lastName: identity.lastName,
            created: user.created,
            updated: user.updated,
        },
    }
}

export const projectMemberService = (log: FastifyBaseLogger) => ({

    async upsert(params: {
        userId: string
        projectId: ProjectId
        projectRoleName: string
    }): Promise<ProjectMember> {
        const project = await projectService.getOneOrThrow(params.projectId)
        const role = await resolveRole(params.projectRoleName, project.platformId)

        const existing = await memberRepo().findOneBy({
            projectId: params.projectId,
            userId: params.userId,
            platformId: project.platformId,
        })
        const memberId = existing?.id ?? apId()

        await memberRepo().upsert(
            {
                id: memberId,
                updated: dayjs().toISOString(),
                userId: params.userId,
                platformId: project.platformId,
                projectId: params.projectId,
                projectRoleId: role.id,
            },
            ['projectId', 'userId', 'platformId'],
        )

        return memberRepo().findOneOrFail({ where: { id: memberId } })
    },

    async list(params: {
        platformId: PlatformId
        projectId?: ProjectId
        cursorRequest: Cursor | null
        limit: number
        projectRoleId?: string
    }): Promise<SeekPage<ProjectMemberWithUser>> {
        const decoded = paginationHelper.decodeCursor(params.cursorRequest)
        const paginator = buildPaginator({
            entity: ProjectMemberEntity,
            query: {
                limit: params.limit,
                order: 'ASC',
                afterCursor: decoded.nextCursor,
                beforeCursor: decoded.previousCursor,
            },
        })

        const qb = memberRepo()
            .createQueryBuilder('project_member')
            .where({ platformId: params.platformId })

        if (!isNil(params.projectId)) {
            qb.andWhere({ projectId: params.projectId })
        }
        if (!isNil(params.projectRoleId)) {
            qb.andWhere({ projectRoleId: params.projectRoleId })
        }

        const { data: rawMembers, cursor } = await paginator.paginate(qb)

        const hydrated = await Promise.all(
            rawMembers.map((m) => hydrateWithUserInfo(m, log)),
        )
        const valid = hydrated.filter((m): m is ProjectMemberWithUser => !isNil(m))

        return paginationHelper.createPage<ProjectMemberWithUser>(valid, cursor)
    },

    async getRole(params: {
        projectId: ProjectId
        userId: UserId
    }): Promise<ProjectRole | null> {
        const project = await projectService.getOneOrThrow(params.projectId)
        const user = await userService.getOneOrFail({ id: params.userId })

        // Project owner always has admin access
        if (user.id === project.ownerId) {
            return resolveRole(DefaultProjectRole.ADMIN, project.platformId)
        }

        // Platform admins on same platform have admin access
        if (user.platformId === project.platformId && user.platformRole === PlatformRole.ADMIN) {
            return resolveRole(DefaultProjectRole.ADMIN, project.platformId)
        }

        // Platform operators on same platform have editor access
        if (user.platformId === project.platformId && user.platformRole === PlatformRole.OPERATOR) {
            return resolveRole(DefaultProjectRole.EDITOR, project.platformId)
        }

        // Fall back to explicit membership
        const membership = await memberRepo().findOneBy({
            projectId: params.projectId,
            userId: params.userId,
        })
        if (isNil(membership)) {
            return null
        }
        return projectRoleService.getOneOrThrowById({ id: membership.projectRoleId })
    },

    async update(params: {
        id: string
        projectId: ProjectId
        platformId: PlatformId
        role: string
    }): Promise<ProjectMember> {
        const role = await resolveRole(params.role, params.platformId)
        const member = await memberRepo().findOneBy({ id: params.id })

        if (isNil(member) || member.projectId !== params.projectId || member.platformId !== params.platformId) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'project_member',
                    entityId: params.id,
                    message: 'Project member not found',
                },
            })
        }

        await memberRepo().update(
            { id: params.id, projectId: params.projectId },
            { projectRoleId: role.id },
        )
        return { ...member, projectRoleId: role.id, updated: dayjs().toISOString() }
    },

    async getIdsOfProjects(params: {
        userId: UserId
        platformId: PlatformId
    }): Promise<string[]> {
        const memberships = await memberRepo().findBy({
            userId: params.userId,
            platformId: Equal(params.platformId),
        })
        return memberships.map((m) => m.projectId)
    },

    async delete(projectId: ProjectId, memberId: string): Promise<void> {
        await memberRepo().delete({ projectId, id: memberId })
    },

    async countTotalUsersByProjects(projectIds: ProjectId[]): Promise<Map<ProjectId, number>> {
        if (projectIds.length === 0) return new Map()

        const rows = await memberRepo()
            .createQueryBuilder('pm')
            .select('pm.projectId', 'pid')
            .addSelect('COUNT(*)', 'total')
            .where('pm.projectId IN (:...projectIds)', { projectIds })
            .groupBy('pm.projectId')
            .getRawMany<{ pid: string; total: string }>()

        return new Map(rows.map((r) => [r.pid, parseInt(r.total, 10)]))
    },

    async countActiveUsersByProjects(projectIds: ProjectId[]): Promise<Map<ProjectId, number>> {
        if (projectIds.length === 0) return new Map()

        const rows = await memberRepo()
            .createQueryBuilder('pm')
            .select('pm.projectId', 'pid')
            .addSelect('COUNT(DISTINCT u.id)', 'total')
            .leftJoin('user', 'u', '"u"."id" = "pm"."userId"')
            .where('pm.projectId IN (:...projectIds)', { projectIds })
            .andWhere('u.status = :status', { status: UserStatus.ACTIVE })
            .groupBy('pm.projectId')
            .getRawMany<{ pid: string; total: string }>()

        return new Map(rows.map((r) => [r.pid, parseInt(r.total, 10)]))
    },
})
