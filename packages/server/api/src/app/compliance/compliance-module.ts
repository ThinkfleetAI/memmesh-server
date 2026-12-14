import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { complianceController } from './compliance-controller'

export const complianceModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(complianceController, { prefix: '/v1/compliance' })
}
