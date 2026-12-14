import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { floByteBillingController } from './billing.controller'
import { chargeableActionController } from './chargeable-action.controller'
import { chargeableActionService } from './chargeable-action.service'
import { floByteLicenseKeyController } from './license-key.controller'
import { floBytePlanDefinitionController } from './plan-definition.controller'
import { floByteStripeWebhookController } from './stripe-webhook.controller'
import { usageAnalyticsController } from './usage-analytics-controller'

export const floByteBillingModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(floByteBillingController, { prefix: '/v1/platform-billing' })
    await app.register(floByteStripeWebhookController, { prefix: '/v1/stripe-billing' })
    await app.register(floByteLicenseKeyController, { prefix: '/v1/license-keys' })
    await app.register(usageAnalyticsController, { prefix: '/v1/platform-usage' })
    await app.register(chargeableActionController, { prefix: '/v1/chargeable-actions' })
    // Super-admin cross-tenant console (organizations list/detail, all-users,
    // impersonation). Frontend plan-management + super-admin pages call this.
    await app.register(floBytePlanDefinitionController, { prefix: '/v1/flobyte-admin' })
    chargeableActionService(app.log).seedDefaults().catch((err) => {
        app.log.error({ err }, '[chargeable-action] seedDefaults failed (non-fatal)')
    })
}
