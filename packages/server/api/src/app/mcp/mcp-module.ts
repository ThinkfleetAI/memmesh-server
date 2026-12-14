import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { platformMustHaveFeatureEnabled } from '../flobyte/flobyte-authorization'
import { mcpServerController } from './mcp-server-controller'

export const mcpServerModule: FastifyPluginAsyncTypebox = async (app) => {
    app.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.mcpEnabled))
    await app.register(mcpServerController, { prefix: '/v1/projects/:projectId/mcp-server' })

}
