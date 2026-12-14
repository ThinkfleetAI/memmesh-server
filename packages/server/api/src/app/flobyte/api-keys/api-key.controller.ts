import { ApiKeyResponseWithoutValue, ApiKeyResponseWithValue, CreateApiKeyRequest, UpdateApiKeyRequest } from '@activepieces/shared'
import { securityAccess } from '@activepieces/server-shared'
import { ApId, assertNotNullOrUndefined, PrincipalType, SeekPage } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { platformMustHaveFeatureEnabled } from '../flobyte-authorization'
import { floByteApiKeyService } from './api-key.service'

export const floByteApiKeyController: FastifyPluginAsyncTypebox = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.apiKeysEnabled))

    app.post('/', CreateRequest, async (req, res) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        const userEmail = 'email' in req.principal ? (req.principal as any).email : undefined
        const newApiKey = await floByteApiKeyService.add({
            platformId,
            displayName: req.body.displayName,
            userEmail,
            createdByUserId: req.principal.id,
            permissions: req.body.permissions,
            projectIds: req.body.projectIds,
        })
        return res.status(StatusCodes.CREATED).send(newApiKey)
    })

    app.get('/', ListRequest, async (req) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        return floByteApiKeyService.list({ platformId })
    })

    // Edit an existing key in place (permissions, display name, rate limit).
    // Without this the only way to change a key's permissions was delete +
    // re-create, which mints a NEW secret and breaks every consumer of the old
    // one — so scopes were effectively frozen at creation time.
    app.patch('/:id', UpdateRequest, async (req) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        return floByteApiKeyService.update({
            id: req.params.id,
            platformId,
            request: req.body,
            log: req.log,
        })
    })

    app.delete('/:id', DeleteRequest, async (req, res) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        const userEmail = 'email' in req.principal ? (req.principal as any).email : undefined
        await floByteApiKeyService.delete({
            id: req.params.id,
            platformId,
            userEmail,
        })
        return res.status(StatusCodes.OK).send()
    })
}

const security = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const ListRequest = {
    ...security,
    schema: {
        response: {
            [StatusCodes.OK]: SeekPage(ApiKeyResponseWithoutValue),
        },
    },
}

const CreateRequest = {
    ...security,
    schema: {
        body: CreateApiKeyRequest,
        response: {
            [StatusCodes.CREATED]: ApiKeyResponseWithValue,
        },
    },
}

const UpdateRequest = {
    ...security,
    schema: {
        params: Type.Object({
            id: ApId,
        }),
        body: UpdateApiKeyRequest,
        response: {
            [StatusCodes.OK]: ApiKeyResponseWithoutValue,
        },
    },
}

const DeleteRequest = {
    ...security,
    schema: {
        params: Type.Object({
            id: ApId,
        }),
    },
}
