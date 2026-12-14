import {
    AgentAlert,
    AgentMetric,
    AgentMetricType,
    AlertSeverity,
    AlertStatus,
    apId,
    ChatbotStatus,
    isNil,
    ListAlertsRequest,
    ListMetricsRequest,
    MetricPeriod,
    ObservabilityOverview,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { IsNull } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { AgentMetricEntity } from './agent-metric-entity'
import { AgentAlertEntity } from './agent-alert-entity'

const metricRepo = repoFactory(AgentMetricEntity)
const alertRepo = repoFactory(AgentAlertEntity)

function getTodayStart(): string {
    const now = new Date()
    now.setUTCHours(0, 0, 0, 0)
    return now.toISOString()
}

export const observabilityService = (log: FastifyBaseLogger) => ({

    async getOverview(params: {
        projectId: string
        platformId: string
    }): Promise<ObservabilityOverview> {
        const { projectId, platformId } = params
        const todayStart = getTodayStart()

        log.info({ projectId, todayStart }, '[ObservabilityService#getOverview]')

        // Memory product has no chatbot/agent runtime; the dashboard reports zero.
        const activeAgents = 0

        // Query today's daily metrics for this project
        const todayMetrics = await metricRepo()
            .createQueryBuilder('m')
            .select('m.metricType', 'metricType')
            .addSelect('SUM(m.value)', 'total')
            .where('m.projectId = :projectId', { projectId })
            .andWhere('m.period = :period', { period: MetricPeriod.DAILY })
            .andWhere('m.periodStart = :todayStart', { todayStart })
            .groupBy('m.metricType')
            .getRawMany<{ metricType: string; total: string }>()

        const metricsMap = new Map<string, number>()
        for (const row of todayMetrics) {
            metricsMap.set(row.metricType, parseFloat(row.total) || 0)
        }

        // Count active alerts
        const activeAlerts = await alertRepo().count({
            where: {
                projectId,
                status: AlertStatus.ACTIVE,
            },
        })

        return {
            activeAgents,
            todayConversations: metricsMap.get(AgentMetricType.CONVERSATIONS) ?? 0,
            todayTokens: metricsMap.get(AgentMetricType.TOKEN_USAGE) ?? 0,
            todayErrors: metricsMap.get(AgentMetricType.ERRORS) ?? 0,
            todayCostCents: metricsMap.get(AgentMetricType.COST_CENTS) ?? 0,
            activeAlerts,
        }
    },

    async getMetrics(params: {
        projectId: string
    } & ListMetricsRequest): Promise<AgentMetric[]> {
        const { projectId, chatbotId, metricType, period, startDate, endDate, limit } = params

        log.info({ projectId, metricType, period }, '[ObservabilityService#getMetrics]')

        const qb = metricRepo()
            .createQueryBuilder('m')
            .where('m.projectId = :projectId', { projectId })
            .orderBy('m.periodStart', 'DESC')

        if (!isNil(chatbotId)) {
            qb.andWhere('m.chatbotId = :chatbotId', { chatbotId })
        }
        if (!isNil(metricType)) {
            qb.andWhere('m.metricType = :metricType', { metricType })
        }
        if (!isNil(period)) {
            qb.andWhere('m.period = :period', { period })
        }
        if (!isNil(startDate)) {
            qb.andWhere('m.periodStart >= :startDate', { startDate })
        }
        if (!isNil(endDate)) {
            qb.andWhere('m.periodStart <= :endDate', { endDate })
        }

        qb.take(limit ?? 100)

        return qb.getMany()
    },

    async recordMetric(params: {
        chatbotId: string | null
        projectId: string
        platformId: string
        metricType: AgentMetricType
        period: MetricPeriod
        periodStart: string
        value: number
        metadata?: unknown
    }): Promise<AgentMetric> {
        const { chatbotId, projectId, platformId, metricType, period, periodStart, value, metadata } = params

        log.info({ chatbotId, projectId, metricType, period, periodStart, value }, '[ObservabilityService#recordMetric]')

        // Try to find existing metric for upsert
        const existing = await metricRepo().findOne({
            where: {
                chatbotId: chatbotId ?? IsNull() as unknown as string,
                metricType,
                period,
                periodStart,
            },
        })

        if (existing) {
            existing.value = existing.value + value
            if (metadata !== undefined) {
                existing.metadata = metadata
            }
            return metricRepo().save(existing)
        }

        const metric = metricRepo().create({
            id: apId(),
            chatbotId: chatbotId ?? undefined,
            projectId,
            platformId,
            metricType,
            period,
            periodStart,
            value,
            metadata: metadata ?? undefined,
        })

        return metricRepo().save(metric)
    },

    async getAlerts(params: {
        projectId: string
    } & ListAlertsRequest): Promise<AgentAlert[]> {
        const { projectId, status, severity, limit } = params

        log.info({ projectId, status, severity }, '[ObservabilityService#getAlerts]')

        const qb = alertRepo()
            .createQueryBuilder('a')
            .where('a.projectId = :projectId', { projectId })
            .orderBy('a.created', 'DESC')

        if (!isNil(status)) {
            qb.andWhere('a.status = :status', { status })
        }
        if (!isNil(severity)) {
            qb.andWhere('a.severity = :severity', { severity })
        }

        qb.take(limit ?? 50)

        return qb.getMany()
    },

    async acknowledgeAlert(alertId: string): Promise<AgentAlert> {
        log.info({ alertId }, '[ObservabilityService#acknowledgeAlert]')

        const alert = await alertRepo().findOneBy({ id: alertId })
        if (isNil(alert)) {
            throw new Error(`Alert not found: ${alertId}`)
        }

        alert.status = AlertStatus.ACKNOWLEDGED
        alert.acknowledgedAt = new Date().toISOString()
        return alertRepo().save(alert)
    },

    async resolveAlert(alertId: string): Promise<AgentAlert> {
        log.info({ alertId }, '[ObservabilityService#resolveAlert]')

        const alert = await alertRepo().findOneBy({ id: alertId })
        if (isNil(alert)) {
            throw new Error(`Alert not found: ${alertId}`)
        }

        alert.status = AlertStatus.RESOLVED
        alert.resolvedAt = new Date().toISOString()
        return alertRepo().save(alert)
    },

    async createAlert(params: {
        projectId: string
        platformId: string
        chatbotId?: string | null
        severity: AlertSeverity
        title: string
        description: string
        metricType?: AgentMetricType
        threshold?: number
        currentValue?: number
    }): Promise<AgentAlert> {
        log.info({ projectId: params.projectId, severity: params.severity, title: params.title }, '[ObservabilityService#createAlert]')

        const alert = alertRepo().create({
            id: apId(),
            projectId: params.projectId,
            platformId: params.platformId,
            chatbotId: params.chatbotId ?? undefined,
            severity: params.severity,
            status: AlertStatus.ACTIVE,
            title: params.title,
            description: params.description,
            metricType: params.metricType ?? undefined,
            threshold: params.threshold ?? undefined,
            currentValue: params.currentValue ?? undefined,
            resolvedAt: undefined,
            acknowledgedAt: undefined,
        })

        return alertRepo().save(alert)
    },
})
