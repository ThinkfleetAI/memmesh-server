import { securityAccess } from '@activepieces/server-shared'
import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { repoFactory } from '../../core/db/repo-factory'
import { UsageRecordEntity, UsageRecordSchema } from './usage-record-entity'
import { projectService } from '../../project/project-service'
import { userService } from '../../user/user-service'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'

const usageRecordRepo = repoFactory<UsageRecordSchema>(UsageRecordEntity)

export const usageAnalyticsController: FastifyPluginAsyncTypebox = async (fastify) => {

    // GET /summary — aggregate usage for the platform
    fastify.get('/summary', SummaryRequest, async (request) => {
        const platformId = request.principal.platform.id
        const { startDate, endDate } = request.query

        const qb = usageRecordRepo()
            .createQueryBuilder('u')
            .where('u."platformId" = :platformId', { platformId })

        if (startDate) qb.andWhere('u.created >= :startDate', { startDate })
        if (endDate) qb.andWhere('u.created <= :endDate', { endDate })

        const totals = await qb
            .select('SUM(u."costCents")', 'totalCostCents')
            .addSelect('COUNT(*)', 'totalRequests')
            .getRawOne()

        // Breakdown by category
        const qb2 = usageRecordRepo()
            .createQueryBuilder('u')
            .where('u."platformId" = :platformId', { platformId })

        if (startDate) qb2.andWhere('u.created >= :startDate', { startDate })
        if (endDate) qb2.andWhere('u.created <= :endDate', { endDate })

        const categoryBreakdown = await qb2
            .select('u.category', 'category')
            .addSelect('SUM(u."costCents")', 'totalCostCents')
            .addSelect('COUNT(*)', 'totalRequests')
            .groupBy('u.category')
            .orderBy('SUM(u."costCents")', 'DESC')
            .getRawMany()

        // Distinct users and projects
        const qb3 = usageRecordRepo()
            .createQueryBuilder('u')
            .where('u."platformId" = :platformId', { platformId })

        if (startDate) qb3.andWhere('u.created >= :startDate', { startDate })
        if (endDate) qb3.andWhere('u.created <= :endDate', { endDate })

        const distinctCounts = await qb3
            .select('COUNT(DISTINCT u."positionId")', 'activeUsers')
            .addSelect('COUNT(DISTINCT u."projectId")', 'activeProjects')
            .getRawOne()

        return {
            totalCostCents: parseInt(totals?.totalCostCents) || 0,
            totalRequests: parseInt(totals?.totalRequests) || 0,
            activeUsers: parseInt(distinctCounts?.activeUsers) || 0,
            activeProjects: parseInt(distinctCounts?.activeProjects) || 0,
            categoryBreakdown: categoryBreakdown.map((r: any) => ({
                category: r.category,
                totalCostCents: parseInt(r.totalCostCents) || 0,
                totalRequests: parseInt(r.totalRequests) || 0,
            })),
        }
    })

    // GET /by-user — per-user usage breakdown
    fastify.get('/by-user', ByUserRequest, async (request) => {
        const platformId = request.principal.platform.id
        const { startDate, endDate, projectId, cursor, limit = 50 } = request.query

        const qb = usageRecordRepo()
            .createQueryBuilder('u')
            .where('u."platformId" = :platformId', { platformId })

        if (startDate) qb.andWhere('u.created >= :startDate', { startDate })
        if (endDate) qb.andWhere('u.created <= :endDate', { endDate })
        if (projectId) qb.andWhere('u."projectId" = :projectId', { projectId })

        const results = await qb
            .select('u."positionId"', 'positionId')
            .addSelect('u."projectId"', 'projectId')
            .addSelect('SUM(u."costCents")', 'totalCostCents')
            .addSelect('COUNT(*)', 'totalRequests')
            .addSelect('MAX(u.created)', 'lastActive')
            .groupBy('u."positionId"')
            .addGroupBy('u."projectId"')
            .orderBy('SUM(u."costCents")', 'DESC')
            .offset(cursor ? parseInt(cursor) : 0)
            .limit(limit + 1)
            .getRawMany()

        const hasMore = results.length > limit
        const data = results.slice(0, limit)

        // Enrich with user emails and project names
        const enriched = await Promise.all(data.map(async (row: any) => {
            let email = 'Unknown'
            try {
                if (row.positionId) {
                    const user = await userService.getMetaInformation({ id: row.positionId })
                    if (user?.email) email = user.email
                }
            }
            catch { /* user may be deleted */ }

            let projectName = 'Unknown'
            try {
                if (row.projectId) {
                    const project = await projectService.getOneOrThrow(row.projectId)
                    projectName = project.displayName
                }
            }
            catch { /* project may be deleted */ }

            return {
                userId: row.positionId ?? 'unknown',
                email,
                projectId: row.projectId ?? 'unknown',
                projectName,
                totalCostCents: parseInt(row.totalCostCents) || 0,
                totalRequests: parseInt(row.totalRequests) || 0,
                lastActive: row.lastActive,
            }
        }))

        return {
            data: enriched,
            next: hasMore ? String((cursor ? parseInt(cursor) : 0) + limit) : null,
        }
    })

    // GET /by-project — per-project usage breakdown
    fastify.get('/by-project', ByProjectRequest, async (request) => {
        const platformId = request.principal.platform.id
        const { startDate, endDate } = request.query

        const qb = usageRecordRepo()
            .createQueryBuilder('u')
            .where('u."platformId" = :platformId', { platformId })

        if (startDate) qb.andWhere('u.created >= :startDate', { startDate })
        if (endDate) qb.andWhere('u.created <= :endDate', { endDate })

        const results = await qb
            .select('u."projectId"', 'projectId')
            .addSelect('SUM(u."costCents")', 'totalCostCents')
            .addSelect('COUNT(*)', 'totalRequests')
            .addSelect('COUNT(DISTINCT u."positionId")', 'userCount')
            .groupBy('u."projectId"')
            .orderBy('SUM(u."costCents")', 'DESC')
            .getRawMany()

        const enriched = await Promise.all(results.map(async (row: any) => {
            let projectName = 'Unknown'
            try {
                if (row.projectId) {
                    const project = await projectService.getOneOrThrow(row.projectId)
                    projectName = project.displayName
                }
            }
            catch { /* project may be deleted */ }

            return {
                projectId: row.projectId ?? 'unknown',
                projectName,
                totalCostCents: parseInt(row.totalCostCents) || 0,
                totalRequests: parseInt(row.totalRequests) || 0,
                userCount: parseInt(row.userCount) || 0,
            }
        }))

        return { data: enriched }
    })

    // GET /user/:userId/conversations — list conversations for a specific user
    fastify.get('/user/:userId/conversations', UserConversationsRequest, async (request) => {
        const platformId = request.principal.platform.id
        const { userId } = request.params
        const { startDate, endDate, cursor, limit = 50 } = request.query

        const qb = usageRecordRepo()
            .createQueryBuilder('u')
            .where('u."platformId" = :platformId', { platformId })
            .andWhere('u."positionId" = :userId', { userId })

        if (startDate) qb.andWhere('u.created >= :startDate', { startDate })
        if (endDate) qb.andWhere('u.created <= :endDate', { endDate })

        const results = await qb
            .select('u."conversationId"', 'conversationId')
            .addSelect('u."chatbotId"', 'chatbotId')
            .addSelect('SUM(u."costCents")', 'totalCostCents')
            .addSelect('COUNT(*)', 'totalRequests')
            .addSelect('MIN(u.created)', 'startedAt')
            .addSelect('MAX(u.created)', 'lastMessageAt')
            .groupBy('u."conversationId"')
            .addGroupBy('u."chatbotId"')
            .orderBy('MAX(u.created)', 'DESC')
            .offset(cursor ? parseInt(cursor) : 0)
            .limit(limit + 1)
            .getRawMany()

        const hasMore = results.length > limit
        const data = results.slice(0, limit)

        return {
            data: data.map((row: any) => ({
                conversationId: row.conversationId ?? 'unknown',
                chatbotId: row.chatbotId ?? 'unknown',
                totalCostCents: parseInt(row.totalCostCents) || 0,
                totalRequests: parseInt(row.totalRequests) || 0,
                startedAt: row.startedAt,
                lastMessageAt: row.lastMessageAt,
            })),
            next: hasMore ? String((cursor ? parseInt(cursor) : 0) + limit) : null,
        }
    })

    // GET /trending — daily usage over time for charting
    fastify.get('/trending', TrendingRequest, async (request) => {
        const platformId = request.principal.platform.id
        const { days = 30 } = request.query

        const since = new Date()
        since.setDate(since.getDate() - days)

        const results = await usageRecordRepo()
            .createQueryBuilder('u')
            .select('DATE(u.created)', 'date')
            .addSelect('SUM(u."costCents")', 'totalCostCents')
            .addSelect('COUNT(*)', 'totalRequests')
            .where('u."platformId" = :platformId', { platformId })
            .andWhere('u.created >= :since', { since: since.toISOString() })
            .groupBy('DATE(u.created)')
            .orderBy('DATE(u.created)', 'ASC')
            .getRawMany()

        return {
            data: results.map((r: any) => ({
                date: r.date,
                totalCostCents: parseInt(r.totalCostCents) || 0,
                totalRequests: parseInt(r.totalRequests) || 0,
            })),
        }
    })
}

// --- Route schemas ---

const DateRangeQuerystring = {
    startDate: Type.Optional(Type.String()),
    endDate: Type.Optional(Type.String()),
}

const PaginationQuerystring = {
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
}

const platformAdminSecurity = {
    security: securityAccess.platformAdminOnly([PrincipalType.USER]),
}

const SummaryRequest = {
    schema: {
        querystring: Type.Object({
            ...DateRangeQuerystring,
        }),
    },
    config: platformAdminSecurity,
}

const ByUserRequest = {
    schema: {
        querystring: Type.Object({
            ...DateRangeQuerystring,
            ...PaginationQuerystring,
            projectId: Type.Optional(Type.String()),
        }),
    },
    config: platformAdminSecurity,
}

const ByProjectRequest = {
    schema: {
        querystring: Type.Object({
            ...DateRangeQuerystring,
        }),
    },
    config: platformAdminSecurity,
}

const UserConversationsRequest = {
    schema: {
        params: Type.Object({
            userId: Type.String(),
        }),
        querystring: Type.Object({
            ...DateRangeQuerystring,
            ...PaginationQuerystring,
        }),
    },
    config: platformAdminSecurity,
}

const TrendingRequest = {
    schema: {
        querystring: Type.Object({
            days: Type.Optional(Type.Number({ minimum: 1, maximum: 365 })),
        }),
    },
    config: platformAdminSecurity,
}
