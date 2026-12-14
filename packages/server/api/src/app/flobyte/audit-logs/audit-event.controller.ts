import { ListAuditEventsRequest } from '@activepieces/shared'
import { securityAccess } from '@activepieces/server-shared'
import { PrincipalType } from '@activepieces/shared'
import { Type } from '@sinclair/typebox'
import { FloByteEventName } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { platformMustHaveFeatureEnabled } from '../flobyte-authorization'
import { floByteAuditEventService } from './audit-event.service'

export const floByteAuditEventController: FastifyPluginAsyncTypebox = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.auditLogEnabled))

    app.get('/', ListAuditEventsEndpoint, async (request) => {
        return floByteAuditEventService.list({
            platformId: request.principal.platform.id,
            cursorRequest: request.query.cursor ?? null,
            limit: request.query.limit ?? 20,
            action: request.query.action ?? undefined,
            projectId: request.query.projectId ?? undefined,
            userId: request.query.userId ?? undefined,
            createdBefore: request.query.createdBefore ?? undefined,
            createdAfter: request.query.createdAfter ?? undefined,
        })
    })

    app.get('/export', ExportAuditEventsEndpoint, async (request, reply) => {
        const csv = await floByteAuditEventService.exportCsv({
            platformId: request.principal.platform.id,
            action: request.query.action ?? undefined,
            projectId: request.query.projectId ?? undefined,
            userId: request.query.userId ?? undefined,
            createdBefore: request.query.createdBefore ?? undefined,
            createdAfter: request.query.createdAfter ?? undefined,
        })
        return reply
            .header('Content-Type', 'text/csv')
            .header('Content-Disposition', 'attachment; filename="audit-events.csv"')
            .send(csv)
    })
}

const ListAuditEventsEndpoint = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.SERVICE, PrincipalType.USER]),
    },
    schema: {
        querystring: ListAuditEventsRequest,
    },
}

const ExportAuditEventsQuerystring = Type.Object({
    action: Type.Optional(Type.Array(Type.Enum(FloByteEventName))),
    projectId: Type.Optional(Type.String()),
    userId: Type.Optional(Type.String()),
    createdBefore: Type.Optional(Type.String()),
    createdAfter: Type.Optional(Type.String()),
})

const ExportAuditEventsEndpoint = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.SERVICE, PrincipalType.USER]),
    },
    schema: {
        querystring: ExportAuditEventsQuerystring,
    },
}
