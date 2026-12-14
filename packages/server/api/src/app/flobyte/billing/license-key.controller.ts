import { AppSystemProp, securityAccess } from '@activepieces/server-shared'
import { ActivepiecesError, ErrorCode, PrincipalType, UserPrincipal } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { FastifyRequest } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { system } from '../../helper/system/system'
import { userService } from '../../user/user-service'
import { floByteLicenseKeyService } from './license-key.service'

async function assertSuperAdmin(request: FastifyRequest): Promise<void> {
    const principal = request.principal as UserPrincipal
    if (principal.type !== PrincipalType.USER) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'Super admin access required' },
        })
    }
    const superAdminEmails = (system.get(AppSystemProp.SUPER_ADMIN_EMAIL) ?? '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length > 0)
    const user = await userService.getOneOrFail({ id: principal.id })
    const identity = await userIdentityService(request.log).getOneOrFail({ id: user.identityId })
    if (!superAdminEmails.includes(identity.email.toLowerCase())) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'Super admin access required' },
        })
    }
}

export const floByteLicenseKeyController: FastifyPluginAsyncTypebox = async (fastify) => {

    fastify.post('/verify', VerifyRequest, async (request) => {
        const { licenseKey } = request.body
        await floByteLicenseKeyService(request.log).activate(
            request.principal.platform.id,
            licenseKey,
        )
    })

    fastify.post('/generate', GenerateRequest, async (request) => {
        await assertSuperAdmin(request)
        const { expiresAt, limits } = request.body
        const licenseKey = floByteLicenseKeyService(request.log).generate({
            expiresAt,
            limits,
        })
        return { licenseKey }
    })
}

const VerifyRequest = {
    schema: {
        body: Type.Object({
            licenseKey: Type.String(),
        }),
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const GenerateRequest = {
    schema: {
        body: Type.Object({
            expiresAt: Type.Optional(Type.Union([Type.String(), Type.Null()])),
            limits: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        }),
        response: {
            [StatusCodes.OK]: Type.Object({
                licenseKey: Type.String(),
            }),
        },
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}
