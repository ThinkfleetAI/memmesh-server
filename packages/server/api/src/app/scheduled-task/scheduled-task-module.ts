import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { scheduledTaskController } from './scheduled-task-controller'

export const scheduledTaskModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(scheduledTaskController, { prefix: '/v1/projects/:projectId/tasks/scheduled' })
}
