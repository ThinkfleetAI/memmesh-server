import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { feedbackController } from './feedback-controller'

export const feedbackModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(feedbackController, { prefix: '/v1/feedback' })
}
