import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    AgentMetricType,
    AlertSeverity,
    AlertStatus,
    ApId,
    ListAlertsRequest,
    ListMetricsRequest,
    MetricPeriod,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { observabilityService } from './observability-service'

export const observabilityController: FastifyPluginAsyncTypebox = async (app) => {

    // GET /overview — get observability overview for the project
    app.get('/overview', GetOverviewRoute, async (req) => {
        return observabilityService(req.log).getOverview({
            projectId: req.params.projectId,
            platformId: req.principal.platform.id,
        })
    })

    // GET /metrics — list metrics with optional filters
    app.get('/metrics', GetMetricsRoute, async (req) => {
        return observabilityService(req.log).getMetrics({
            projectId: req.params.projectId,
            chatbotId: req.query.chatbotId,
            metricType: req.query.metricType,
            period: req.query.period,
            startDate: req.query.startDate,
            endDate: req.query.endDate,
            limit: req.query.limit,
        })
    })

    // GET /alerts — list alerts with optional filters
    app.get('/alerts', GetAlertsRoute, async (req) => {
        return observabilityService(req.log).getAlerts({
            projectId: req.params.projectId,
            status: req.query.status,
            severity: req.query.severity,
            limit: req.query.limit,
        })
    })

    // POST /alerts/:alertId/acknowledge — acknowledge an alert
    app.post('/alerts/:alertId/acknowledge', AcknowledgeAlertRoute, async (req) => {
        return observabilityService(req.log).acknowledgeAlert(req.params.alertId)
    })

    // POST /alerts/:alertId/resolve — resolve an alert
    app.post('/alerts/:alertId/resolve', ResolveAlertRoute, async (req) => {
        return observabilityService(req.log).resolveAlert(req.params.alertId)
    })
}

// Security configs
const ObservabilityReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER],
            Permission.READ_AUDIT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['observability'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const ObservabilityWriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER],
            Permission.READ_AUDIT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['observability'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const GetOverviewRoute = {
    ...ObservabilityReadSecurity,
    schema: {
        ...ObservabilityReadSecurity.schema,
        description: 'Get observability overview for the project',
    },
}

const GetMetricsRoute = {
    ...ObservabilityReadSecurity,
    schema: {
        ...ObservabilityReadSecurity.schema,
        description: 'List agent metrics with optional filters',
        querystring: ListMetricsRequest,
    },
}

const GetAlertsRoute = {
    ...ObservabilityReadSecurity,
    schema: {
        ...ObservabilityReadSecurity.schema,
        description: 'List agent alerts with optional filters',
        querystring: ListAlertsRequest,
    },
}

const AcknowledgeAlertRoute = {
    ...ObservabilityWriteSecurity,
    schema: {
        ...ObservabilityWriteSecurity.schema,
        description: 'Acknowledge an alert',
        params: Type.Object({ projectId: ApId, alertId: ApId }),
    },
}

const ResolveAlertRoute = {
    ...ObservabilityWriteSecurity,
    schema: {
        ...ObservabilityWriteSecurity.schema,
        description: 'Resolve an alert',
        params: Type.Object({ projectId: ApId, alertId: ApId }),
    },
}
