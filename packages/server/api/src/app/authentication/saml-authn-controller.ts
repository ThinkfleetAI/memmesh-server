import { AppSystemProp, networkUtils, securityAccess } from '@activepieces/server-shared'
import {
    ApplicationEventName,
    assertNotNullOrUndefined,
    UserIdentityProvider,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { applicationEvents } from '../helper/application-events'
import { domainHelper } from '../helper/domain-helper'
import { system } from '../helper/system/system'
import { platformUtils } from '../platform/platform.utils'
import { authenticationService } from './authentication.service'
import { samlAuthnProvider } from './saml-authn-provider'

/**
 * SAML SSO routes.
 * Controlled by AP_SAML_ENABLED feature flag.
 * Registered at /v1/authn/saml — matches the ACS URL published in flags.
 */
export const samlAuthnController: FastifyPluginAsyncTypebox = async (app) => {
    // Feature flag gate — return 404 if SAML is not enabled
    app.addHook('preHandler', async (_request, reply) => {
        if (process.env.AP_SAML_ENABLED !== 'true') {
            return reply.status(StatusCodes.NOT_FOUND).send({
                message: 'SAML SSO is not enabled on this platform',
            })
        }
    })

    /**
     * POST /acs — Assertion Consumer Service.
     * The IdP redirects/posts here after the user authenticates.
     * Receives SAMLResponse in form-urlencoded body, validates the assertion,
     * creates/links the user, and redirects to the frontend with a token.
     */
    app.post('/acs', AcsRequestOptions, async (request, reply) => {
        const platformId = await platformUtils.getPlatformIdForRequest(request)
        assertNotNullOrUndefined(platformId, 'Platform ID is required for SAML ACS')

        const samlResponseBody = request.body as Record<string, string>
        const claims = await samlAuthnProvider.handleAcsCallback(platformId, samlResponseBody)

        const response = await authenticationService(request.log).federatedAuthn({
            email: claims.email,
            firstName: claims.firstName,
            lastName: claims.lastName,
            newsLetter: false,
            trackEvents: false,
            provider: UserIdentityProvider.SAML,
            predefinedPlatformId: platformId,
            editionSlug: request.edition?.slug ?? null,
        })

        const responsePlatformId = response.platformId
        assertNotNullOrUndefined(responsePlatformId, 'Platform ID is required')
        applicationEvents(request.log).sendUserEvent({
            platformId: responsePlatformId,
            userId: response.id,
            projectId: response.projectId,
            ip: networkUtils.extractClientRealIp(request, system.get(AppSystemProp.CLIENT_REAL_IP_HEADER)),
        }, {
            action: ApplicationEventName.USER_SIGNED_IN,
            data: {},
        })

        // Redirect to the frontend with the token so the SPA can store it
        const frontendUrl = await domainHelper.getPublicUrl({
            path: '/redirect',
            platformId: responsePlatformId,
        })
        const redirectUrl = new URL(frontendUrl)
        redirectUrl.searchParams.set('code', response.token)

        return reply.redirect(redirectUrl.toString())
    })

    /**
     * GET /metadata — Serve the SP metadata XML.
     * IdP administrators paste this URL (or its content) when configuring the SP
     * on their side.
     */
    app.get('/metadata', MetadataRequestOptions, async (request, reply) => {
        const platformId = await platformUtils.getPlatformIdForRequest(request)
        assertNotNullOrUndefined(platformId, 'Platform ID is required for SAML metadata')

        const metadata = await samlAuthnProvider.getSpMetadata(platformId)

        return reply
            .header('Content-Type', 'application/xml')
            .send(metadata)
    })
}

const AcsRequestOptions = {
    config: {
        security: securityAccess.public(),
    },
    schema: {
        // SAMLResponse comes as application/x-www-form-urlencoded
        // We accept any object shape since IdPs vary in what they post
        body: Type.Record(Type.String(), Type.String()),
    },
}

const MetadataRequestOptions = {
    config: {
        security: securityAccess.public(),
    },
    schema: {},
}
