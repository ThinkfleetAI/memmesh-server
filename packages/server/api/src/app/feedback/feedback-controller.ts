import { securityAccess } from '@activepieces/server-shared'
import {
    PrincipalType,
    SubmitFeedbackRequest,
    SubmitFeedbackResponse,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { feedbackService } from './feedback-service'

export const feedbackController: FastifyPluginAsyncTypebox = async (app) => {

    app.post('/', {
        config: {
            security: securityAccess.publicPlatform(
                [PrincipalType.USER],
            ),
        },
        schema: {
            tags: ['feedback'],
            description: 'Submit feedback (bug report or feature request)',
            body: SubmitFeedbackRequest,
            response: {
                200: SubmitFeedbackResponse,
            },
        },
    }, async (req) => {
        const principal = req.principal as { id: string, email?: string, platform: { id: string } }
        return feedbackService(req.log).submit({
            request: req.body,
            userEmail: principal.email ?? 'unknown',
            platformId: principal.platform?.id ?? 'unknown',
        })
    })
}
