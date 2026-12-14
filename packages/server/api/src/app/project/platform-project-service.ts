import {
    Cursor,
    isNil,
    PlatformId,
    Project,
    ProjectId,
    ProjectType,
    ProjectWithLimits,
    SeekPage,
    spreadIfDefined,
    TeamProjectsLimit,
    UpdateProjectPlatformRequest,
    UserId,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { Equal, ILike, In, IsNull } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { transaction } from '../core/db/transaction'
import { buildPaginator } from '../helper/pagination/build-paginator'
import { paginationHelper } from '../helper/pagination/pagination-utils'
import { Order } from '../helper/pagination/paginator'
import { platformService } from '../platform/platform.service'
import { ProjectEntity } from './project-entity'
import { applyProjectsAccessFilters, projectService } from './project-service'
import { projectMemberService } from '../project-members/project-member.service'
import { projectLimitsService } from './project-plan.service'

const projRepo = repoFactory(ProjectEntity)

async function attachAnalyticsAndPlan(
    projects: Project[],
    log: FastifyBaseLogger,
): Promise<ProjectWithLimits[]> {
    if (projects.length === 0) return []

    const ids = projects.map((p) => p.id)
    const members = projectMemberService(log)
    const plans = projectLimitsService(log)

    const [totalUsers, activeUsers, planMap] = await Promise.all([
        members.countTotalUsersByProjects(ids),
        members.countActiveUsersByProjects(ids),
        plans.getOrCreateDefaultPlansForProjects(ids),
    ])

    return projects.map((project) => ({
        ...project,
        plan: planMap.get(project.id)!,
        analytics: {
            totalUsers: totalUsers.get(project.id) ?? 0,
            activeUsers: activeUsers.get(project.id) ?? 0,
            totalFlows: 0,
            activeFlows: 0,
        },
    }))
}

export const platformProjectService = (log: FastifyBaseLogger) => ({

    async getForPlatform(params: {
        userId: string
        platformId: string
        displayName?: string
        externalId?: string
        cursorRequest: Cursor | null
        limit: number
        types?: ProjectType[]
        isPrivileged: boolean
    }): Promise<SeekPage<ProjectWithLimits>> {
        const decoded = paginationHelper.decodeCursor(params.cursorRequest)
        const paginator = buildPaginator({
            entity: ProjectEntity,
            query: {
                limit: params.limit,
                afterCursor: decoded.nextCursor,
                beforeCursor: decoded.previousCursor,
                orderBy: [
                    { field: 'type', order: Order.ASC },
                    { field: 'displayName', order: Order.ASC },
                    { field: 'id', order: Order.ASC },
                ],
            },
        })

        const where: Record<string, unknown> = {
            platformId: Equal(params.platformId),
            deleted: IsNull(),
        }
        if (params.displayName) {
            where.displayName = ILike(`%${params.displayName}%`)
        }
        if (params.externalId) {
            where.externalId = params.externalId
        }
        if (params.types && params.types.length > 0) {
            where.type = In(params.types)
        }

        const qb = projRepo().createQueryBuilder('project').where(where)
        await applyProjectsAccessFilters(qb, {
            platformId: params.platformId,
            userId: params.userId,
            isPrivileged: params.isPrivileged,
        })

        const { data, cursor } = await paginator.paginate(qb)
        const enriched = await attachAnalyticsAndPlan(data, log)
        return paginationHelper.createPage<ProjectWithLimits>(enriched, cursor)
    },

    async update(params: {
        projectId: ProjectId
        request: UpdateProjectPlatformRequest
        platformId?: PlatformId
    }): Promise<ProjectWithLimits> {
        const project = await projectService.getOneOrThrow(params.projectId)
        await projectService.update(params.projectId, {
            type: project.type,
            ...params.request,
        })

        if (!isNil(params.request.plan)) {
            const { plan: platformPlan } = await platformService.getOneWithPlanOrThrow(project.platformId)
            if (platformPlan.teamProjectsLimit !== TeamProjectsLimit.NONE) {
                await projectLimitsService(log).upsert(
                    {
                        ...spreadIfDefined('pieces', params.request.plan.pieces),
                        ...spreadIfDefined('piecesFilterType', params.request.plan.piecesFilterType),
                    },
                    params.projectId,
                )
            }
        }
        return this.getWithPlanAndUsageOrThrow(params.projectId)
    },

    async getWithPlanAndUsageOrThrow(projectId: string): Promise<ProjectWithLimits> {
        const project = await projRepo().findOneByOrFail({ id: projectId })
        const [result] = await attachAnalyticsAndPlan([project], log)
        return result
    },

    async deletePersonalProjectForUser(params: {
        userId: UserId
        platformId: PlatformId
    }): Promise<void> {
        const personal = await projRepo().findOneBy({
            platformId: params.platformId,
            ownerId: params.userId,
            type: ProjectType.PERSONAL,
        })
        if (!isNil(personal)) {
            await this.hardDelete({ id: personal.id, platformId: params.platformId })
        }
    },

    async hardDelete(params: { id: ProjectId; platformId: PlatformId }): Promise<void> {
        await transaction(async (em) => {
            await projRepo(em).delete({ id: params.id, platformId: params.platformId })
        })
    },
})
