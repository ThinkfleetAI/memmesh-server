import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'

import { memorySettingsController } from './memory-settings-controller'

export const memorySettingsModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(memorySettingsController, {
        prefix: '/v1/projects/:projectId/memory-settings',
    })
}
