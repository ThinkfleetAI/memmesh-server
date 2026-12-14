import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { brainConsumptionController, brainController } from './brain-controller'
import { brainConnectorSourceController } from './brain-connector-source-controller'

export const brainModule: FastifyPluginAsyncTypebox = async (app) => {
    // Sell side — a project manages the brains it owns.
    await app.register(brainController, { prefix: '/v1/projects/:projectId/brains' })
    // Live-brain connector sources — same project-scoped prefix.
    await app.register(brainConnectorSourceController, { prefix: '/v1/projects/:projectId/brains' })
    // Buy side — catalog browse + MeshKey-authenticated consumption. Mounted
    // outside the project prefix: a buyer browsing or consuming has no claim on
    // the project that owns the brain (runbook §13.1/§13.4).
    await app.register(brainConsumptionController, { prefix: '/v1/brains' })
}
