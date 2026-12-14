import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { authenticationController } from './authentication.controller'
import { localAuthnController } from './local-authn.controller'

export const authenticationModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(authenticationController, {
        prefix: '/v1/authentication',
    })
    await app.register(localAuthnController, {
        prefix: '/v1/authn/local',
    })
}
