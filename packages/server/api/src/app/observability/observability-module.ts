import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { observabilityController } from './observability-controller'

export const observabilityModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(observabilityController, { prefix: '/v1/projects/:projectId/observability' })
}
