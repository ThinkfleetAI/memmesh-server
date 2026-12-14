import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { providerController } from './provider.controller'

export const providerModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(providerController, { prefix: '/v1/providers' })
}
