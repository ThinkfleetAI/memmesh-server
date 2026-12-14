import { securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    CreateProjectRoleRequestBody,
    ListProjectMembersForProjectRoleRequestQuery,
    PrincipalType,
    ProjectRole,
    SeekPage,
    UpdateProjectRoleRequestBody,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { platformMustHaveFeatureEnabled } from '../flobyte-authorization'
import { floByteProjectRoleService } from './project-role.service'

const DEFAULT_LIMIT_SIZE = 10

export const floByteProjectRoleController: FastifyPluginAsyncTypebox = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.projectRolesEnabled))

    app.get('/:id', GetProjectRoleRequest, async (req) => {
        return floByteProjectRoleService.getOneOrThrowById({ id: req.params.id })
    })

    app.get('/:id/project-members', ListProjectMembersRequest, async (req) => {
        return floByteProjectRoleService.listProjectMembers({
            roleId: req.params.id,
            platformId: req.principal.platform.id,
            log: req.log,
        })
    })

    app.get('/', ListProjectRolesRequest, async (req) => {
        return floByteProjectRoleService.list({ platformId: req.principal.platform.id })
    })

    app.post('/', CreateProjectRoleRequest, async (req, reply) => {
        await platformMustHaveFeatureEnabled((p) => p.plan.customRolesEnabled).call(app, req, reply)
        const projectRole = await floByteProjectRoleService.create(req.principal.platform.id, req.body)
        return reply.code(StatusCodes.CREATED).send(projectRole)
    })

    app.post('/:id', UpdateProjectRoleRequest, async (req) => {
        return floByteProjectRoleService.update({
            id: req.params.id,
            platformId: req.principal.platform.id,
            name: req.body.name,
            permissions: req.body.permissions,
            monthlyAiBudgetCents: req.body.monthlyAiBudgetCents,
        })
    })

    app.delete('/:name', DeleteProjectRoleRequest, async (req, reply) => {
        await platformMustHaveFeatureEnabled((p) => p.plan.customRolesEnabled).call(app, req, reply)
        await floByteProjectRoleService.delete({
            name: req.params.name,
            platformId: req.principal.platform.id,
        })
        return reply.code(StatusCodes.NO_CONTENT).send()
    })
}

const platformAccess = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
    },
}

const platformAdminAccess = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
}

const GetProjectRoleRequest = {
    ...platformAccess,
    schema: {
        params: Type.Object({ id: ApId }),
    },
}

const ListProjectRolesRequest = {
    ...platformAccess,
    schema: {
        response: {
            [StatusCodes.OK]: SeekPage(ProjectRole),
        },
    },
}

const ListProjectMembersRequest = {
    ...platformAccess,
    schema: {
        params: Type.Object({ id: ApId }),
        querystring: ListProjectMembersForProjectRoleRequestQuery,
    },
}

const CreateProjectRoleRequest = {
    ...platformAdminAccess,
    schema: {
        body: CreateProjectRoleRequestBody,
        response: {
            [StatusCodes.CREATED]: ProjectRole,
        },
    },
}

const UpdateProjectRoleRequest = {
    ...platformAdminAccess,
    schema: {
        body: UpdateProjectRoleRequestBody,
        params: Type.Object({ id: ApId }),
        response: {
            [StatusCodes.OK]: ProjectRole,
        },
    },
}

const DeleteProjectRoleRequest = {
    ...platformAdminAccess,
    schema: {
        params: Type.Object({ name: Type.String() }),
    },
}
