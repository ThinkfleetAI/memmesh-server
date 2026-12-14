import { securityAccess } from '@activepieces/server-shared'
import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { mfaService } from './mfa-service'

/**
 * MFA/2FA controller.
 * Controlled by AP_MFA_ENABLED feature flag.
 * All routes require authenticated USER principal.
 */
export const mfaController: FastifyPluginAsyncTypebox = async (app) => {
    // Feature flag gate — return 404 if MFA is not enabled
    app.addHook('preHandler', async (_request, reply) => {
        if (process.env.AP_MFA_ENABLED !== 'true') {
            return reply.status(StatusCodes.NOT_FOUND).send({
                message: 'MFA is not enabled on this platform',
            })
        }
    })

    app.post('/enroll', EnrollRequest, async (req) => {
        return mfaService(req.log).enroll({
            userId: req.principal.id,
        })
    })

    app.post('/verify', VerifyRequest, async (req) => {
        return mfaService(req.log).verify({
            userId: req.principal.id,
            code: req.body.code,
        })
    })

    app.get('/status', StatusRequest, async (req) => {
        const required = await mfaService(req.log).isRequired({
            userId: req.principal.id,
        })
        return { enabled: required }
    })

    app.post('/disable', DisableRequest, async (req, res) => {
        // Require valid TOTP code to disable MFA
        const { valid } = await mfaService(req.log).verify({
            userId: req.principal.id,
            code: req.body.code,
        })
        if (!valid) {
            return res.status(StatusCodes.FORBIDDEN).send({
                message: 'Invalid TOTP code',
            })
        }
        await mfaService(req.log).disable({ userId: req.principal.id })
        return res.status(StatusCodes.NO_CONTENT).send()
    })
}

const userAuth = {
    config: {
        security: securityAccess.unscoped([PrincipalType.USER]),
    },
}

const EnrollRequest = {
    ...userAuth,
    schema: {
        tags: ['mfa'],
        description: 'Start MFA enrollment — returns TOTP secret and provisioning URI',
        response: {
            [StatusCodes.OK]: Type.Object({
                secret: Type.String(),
                provisioningUri: Type.String(),
            }),
        },
    },
}

const VerifyRequest = {
    ...userAuth,
    schema: {
        tags: ['mfa'],
        description: 'Verify a TOTP code (also completes enrollment on first use)',
        body: Type.Object({
            code: Type.String({ minLength: 6, maxLength: 6 }),
        }),
        response: {
            [StatusCodes.OK]: Type.Object({
                valid: Type.Boolean(),
            }),
        },
    },
}

const StatusRequest = {
    ...userAuth,
    schema: {
        tags: ['mfa'],
        description: 'Check if MFA is enabled for the current user',
        response: {
            [StatusCodes.OK]: Type.Object({
                enabled: Type.Boolean(),
            }),
        },
    },
}

const DisableRequest = {
    ...userAuth,
    schema: {
        tags: ['mfa'],
        description: 'Disable MFA (requires valid TOTP code)',
        body: Type.Object({
            code: Type.String({ minLength: 6, maxLength: 6 }),
        }),
    },
}
