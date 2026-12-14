import { securityAccess } from '@activepieces/server-shared'
import { PrincipalType, SERVICE_KEY_SECURITY_OPENAPI } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { cognitoAdminService } from './cognito-admin-service'

/**
 * Cognito Admin API — platform admin endpoints for managing MFA and SSO
 * through AWS Cognito. These are thin wrappers around the Cognito Admin API.
 */
export const cognitoAdminController: FastifyPluginAsyncTypebox = async (app) => {

    // ─── MFA ────────────────────────────────────────────────────────────

    app.get('/mfa', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['cognito-admin'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        const service = cognitoAdminService(req.log)
        if (!service.isConfigured()) {
            return { configured: false, mfaEnabled: false, mfaConfiguration: 'OFF', softwareTokenEnabled: false, smsEnabled: false }
        }
        try {
            const config = await service.getMfaConfig()
            return { configured: true, ...config }
        }
        catch (err) {
            req.log.warn({ error: err instanceof Error ? err.message : String(err) }, 'Cognito MFA config fetch failed — AWS credentials may not be available')
            return { configured: false, mfaEnabled: false, mfaConfiguration: 'OFF', softwareTokenEnabled: false, smsEnabled: false, error: 'AWS credentials not configured for Cognito Admin API' }
        }
    })

    app.post('/mfa', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['cognito-admin'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            body: Type.Object({
                mfaConfiguration: Type.Union([
                    Type.Literal('OFF'),
                    Type.Literal('ON'),
                    Type.Literal('OPTIONAL'),
                ]),
                enableSoftwareToken: Type.Boolean(),
            }),
        },
    }, async (req) => {
        const service = cognitoAdminService(req.log)
        if (!service.isConfigured()) {
            return { error: 'Cognito is not configured' }
        }
        try {
            await service.setMfaConfig({
                mfaConfiguration: req.body.mfaConfiguration,
                enableSoftwareToken: req.body.enableSoftwareToken,
            })
            return { success: true }
        }
        catch (err) {
            req.log.warn({ error: err instanceof Error ? err.message : String(err) }, 'Cognito MFA update failed')
            return { error: 'AWS credentials not configured for Cognito Admin API' }
        }
    })

    // ─── SSO (Identity Providers) ───────────────────────────────────────

    app.get('/sso/providers', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['cognito-admin'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        const service = cognitoAdminService(req.log)
        if (!service.isConfigured()) {
            return { configured: false, providers: [] }
        }
        try {
            const providers = await service.listIdentityProviders()
            return { configured: true, providers }
        }
        catch (err) {
            req.log.warn({ error: err instanceof Error ? err.message : String(err) }, 'Cognito SSO providers fetch failed')
            return { configured: false, providers: [], error: 'AWS credentials not configured' }
        }
    })

    app.get('/sso/providers/:name', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['cognito-admin'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            params: Type.Object({ name: Type.String() }),
        },
    }, async (req) => {
        const service = cognitoAdminService(req.log)
        return service.getIdentityProvider(req.params.name)
    })

    app.post('/sso/providers', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['cognito-admin'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            body: Type.Object({
                providerName: Type.String(),
                providerType: Type.Union([Type.Literal('SAML'), Type.Literal('OIDC')]),
                providerDetails: Type.Record(Type.String(), Type.String()),
                attributeMapping: Type.Optional(Type.Record(Type.String(), Type.String())),
                idpIdentifiers: Type.Optional(Type.Array(Type.String())),
            }),
        },
    }, async (req, reply) => {
        const service = cognitoAdminService(req.log)
        await service.createIdentityProvider(req.body)
        return reply.status(StatusCodes.CREATED).send({ success: true })
    })

    app.post('/sso/providers/:name', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['cognito-admin'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            params: Type.Object({ name: Type.String() }),
            body: Type.Object({
                providerDetails: Type.Optional(Type.Record(Type.String(), Type.String())),
                attributeMapping: Type.Optional(Type.Record(Type.String(), Type.String())),
                idpIdentifiers: Type.Optional(Type.Array(Type.String())),
            }),
        },
    }, async (req) => {
        const service = cognitoAdminService(req.log)
        await service.updateIdentityProvider({
            providerName: req.params.name,
            ...req.body,
        })
        return { success: true }
    })

    app.delete('/sso/providers/:name', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['cognito-admin'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            params: Type.Object({ name: Type.String() }),
        },
    }, async (req, reply) => {
        const service = cognitoAdminService(req.log)
        await service.deleteIdentityProvider(req.params.name)
        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}
