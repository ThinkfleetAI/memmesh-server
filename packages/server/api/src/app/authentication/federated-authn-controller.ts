import { AppSystemProp, networkUtils, securityAccess } from '@activepieces/server-shared'
import {
    ApplicationEventName,
    assertNotNullOrUndefined,
    ClaimTokenRequest,
    ThirdPartyAuthnProviderEnum,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { applicationEvents } from '../helper/application-events'
import { system } from '../helper/system/system'
import { platformUtils } from '../platform/platform.utils'
import { federatedAuthnService } from './federated-authn-service'
import { clearSessionCookie, setSessionCookie } from './session-cookie'

export const federatedAuthnController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/login', LoginRequestOptions, async (request) => {
        const platformId = await platformUtils.getPlatformIdForRequest(request)
        return federatedAuthnService(request.log).login({
            platformId: platformId ?? undefined,
            providerName: request.query.providerName,
            identityProvider: request.query.identityProvider,
        })
    })

    app.get('/logout', LogoutRequestOptions, async (request, reply) => {
        const platformId = await platformUtils.getPlatformIdForRequest(request)
        const result = await federatedAuthnService(request.log).logout({
            platformId: platformId ?? undefined,
        })
        clearSessionCookie(reply)
        return result
    })

    app.post('/claim', ClaimRequestOptions, async (request, reply) => {
        const platformId = await platformUtils.getPlatformIdForRequest(request)
        const response = await federatedAuthnService(request.log).claim({
            platformId: platformId ?? undefined,
            providerName: request.body.providerName,
            code: request.body.code,
            state: request.body.state,
            redirectUri: request.body.redirectUri,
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

        if (response.token) setSessionCookie(reply, response.token)
        return response
    })
}

const LoginRequestOptions = {
    config: {
        security: securityAccess.public(),
    },
    schema: {
        querystring: Type.Object({
            providerName: Type.Optional(Type.Enum(ThirdPartyAuthnProviderEnum)),
            identityProvider: Type.Optional(Type.String()),
        }),
    },
}

const LogoutRequestOptions = {
    config: {
        security: securityAccess.public(),
    },
    schema: {
        response: {
            200: Type.Object({
                logoutUrl: Type.String(),
            }),
        },
    },
}

const ClaimRequestOptions = {
    config: {
        security: securityAccess.public(),
    },
    schema: {
        body: ClaimTokenRequest,
    },
}
