import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'

import { brainPurchaseController, sellerAccountController, stripeConnectWebhookController } from './marketplace-controller'
import { settlementJobModule } from './settlement-job-module'

export const marketplaceModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(settlementJobModule)
    await app.register(sellerAccountController, {
        prefix: '/v1/projects/:projectId/seller-account',
    })
    // Buy side — checkout, cancel, and "what have I bought / what do I owe".
    await app.register(brainPurchaseController, {
        prefix: '/v1/projects/:projectId/purchases',
    })
    // Connect events are signed with their own secret, so they get their own
    // endpoint rather than sharing /v1/stripe-billing.
    await app.register(stripeConnectWebhookController, {
        prefix: '/v1/stripe-connect-webhook',
    })
}
