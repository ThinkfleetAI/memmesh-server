import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    CreateScheduledTaskRequest,
    Permission,
    PlatformUsageMetric,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
    UpdateScheduledTaskRequest,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { floByteBillingService } from '../flobyte/billing/billing.service'
import { scheduledTaskService } from './scheduled-task-service'

export const scheduledTaskController: FastifyPluginAsyncTypebox = async (app) => {

    // GET /v1/projects/:projectId/tasks/scheduled
    app.get('/', ListRoute, async (req) => {
        return scheduledTaskService(req.log).list(req.projectId)
    })

    // POST /v1/projects/:projectId/tasks/scheduled
    app.post('/', CreateRoute, async (req) => {
        await floByteBillingService(req.log).checkQuota(req.principal.platform.id, PlatformUsageMetric.SCHEDULED_TASKS)
        return scheduledTaskService(req.log).create({
            projectId: req.projectId,
            request: req.body,
            createdById: req.principal.id,
        })
    })

    // PATCH /v1/projects/:projectId/tasks/scheduled/:scheduledTaskId
    app.patch('/:scheduledTaskId', UpdateRoute, async (req) => {
        return scheduledTaskService(req.log).update({
            id: req.params.scheduledTaskId,
            projectId: req.projectId,
            request: req.body,
        })
    })

    // POST /v1/projects/:projectId/tasks/scheduled/:scheduledTaskId/run
    app.post('/:scheduledTaskId/run', RunNowRoute, async (req) => {
        await scheduledTaskService(req.log).updateLastRunAt(req.params.scheduledTaskId)
        return { success: true }
    })

    // DELETE /v1/projects/:projectId/tasks/scheduled/:scheduledTaskId
    app.delete('/:scheduledTaskId', DeleteRoute, async (req) => {
        await scheduledTaskService(req.log).delete({
            id: req.params.scheduledTaskId,
            projectId: req.projectId,
        })
        return {}
    })
}

const ReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER],
            Permission.READ_FLOW,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['scheduled-tasks'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const WriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER],
            Permission.WRITE_FLOW,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['scheduled-tasks'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const ListRoute = {
    ...ReadSecurity,
    schema: {
        ...ReadSecurity.schema,
        description: 'List scheduled tasks for a project',
    },
}

const CreateRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        description: 'Create a scheduled task',
        body: CreateScheduledTaskRequest,
    },
}

const UpdateRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        description: 'Update a scheduled task',
        params: Type.Object({ projectId: ApId, scheduledTaskId: ApId }),
        body: UpdateScheduledTaskRequest,
    },
}

const RunNowRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        description: 'Run a scheduled task immediately',
        params: Type.Object({ projectId: ApId, scheduledTaskId: ApId }),
    },
}

const DeleteRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        description: 'Delete a scheduled task',
        params: Type.Object({ projectId: ApId, scheduledTaskId: ApId }),
    },
}
