import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'

import { meshKeyController } from './mesh-key-controller'

export const meshKeyModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(meshKeyController, {
        prefix: '/v1/projects/:projectId/mesh-keys',
    })
}
