import { AddSigningKeyRequestBody } from '@activepieces/shared'
import { securityAccess } from '@activepieces/server-shared'
import { ActivepiecesError, ApId, assertNotNullOrUndefined, ErrorCode, isNil, PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { platformMustHaveFeatureEnabled } from '../flobyte-authorization'
import { floByteSigningKeyService } from './signing-key.service'

export const floByteSigningKeyController: FastifyPluginAsyncTypebox = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.embeddingEnabled))

    app.post('/', AddSigningKeyRequest, async (req, res) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        const newSigningKey = await floByteSigningKeyService.add({
            platformId,
            displayName: req.body.displayName,
        })
        return res.status(StatusCodes.CREATED).send(newSigningKey)
    })

    app.get('/', ListSigningKeysRequest, async (req) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        return floByteSigningKeyService.list({ platformId })
    })

    app.get('/:id', GetSigningKeyRequest, async (req) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        const signingKey = await floByteSigningKeyService.get({ id: req.params.id })
        if (isNil(signingKey)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { message: `SigningKey with id ${req.params.id} not found` },
            })
        }
        return signingKey
    })

    app.delete('/:id', DeleteSigningKeyRequest, async (req, res) => {
        const platformId = req.principal.platform.id
        assertNotNullOrUndefined(platformId, 'platformId')
        await floByteSigningKeyService.delete({ id: req.params.id, platformId })
        return res.status(StatusCodes.OK).send()
    })
}

const security = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const ListSigningKeysRequest = { ...security }

const AddSigningKeyRequest = {
    ...security,
    schema: {
        body: AddSigningKeyRequestBody,
    },
}

const GetSigningKeyRequest = {
    ...security,
    schema: {
        params: Type.Object({ id: ApId }),
    },
}

const DeleteSigningKeyRequest = {
    ...security,
    schema: {
        params: Type.Object({ id: ApId }),
    },
}
