import { ApSubscriptionStatus } from './billing.types'
import { AppSystemProp, exceptionHandler, securityAccess } from '@activepieces/server-shared'
import { isNil, PlanName } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { FastifyRequest } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import Stripe from 'stripe'
import { system } from '../../helper/system/system'
import { floByteAiCreditsService } from './ai-credits.service'
import { floByteSmsCreditsService } from './sms-credits.service'
import { floByteVoiceMinutesCreditsService } from './voice-minutes-credits.service'
import { floByteMeetingMinutesCreditsService } from './meeting-minutes-credits.service'
import { floByteWebSearchCreditsService } from './web-search-credits.service'
import { FLOBYTE_PRICING } from './billing.config'
import { FLOBYTE_ACTIVE_FLOWS_PRICE_ID, FLOBYTE_PHONE_NUMBERS_PRICE_ID, FLOBYTE_FREE_PLAN } from './billing.config'
import { floByteBillingService } from './billing.service'
import { floBytePlanDefinitionService } from './plan-definition.service'
import { FloByteStripeCheckoutType, floByteStripeService } from './stripe.service'
import { brainPurchaseMetadata, brainPurchaseService } from '../../marketplace/brain-purchase.service'

export const floByteStripeWebhookController: FastifyPluginAsyncTypebox = async (fastify) => {
    fastify.post(
        '/stripe/webhook',
        WebhookRequest,
        async (request: FastifyRequest, reply) => {
            try {
                const payload = request.rawBody as string
                const signature = request.headers['stripe-signature'] as string

                const stripe = floByteStripeService(request.log).getStripe()
                if (isNil(stripe)) {
                    return await reply.status(StatusCodes.OK).send({ received: true })
                }

                const webhookSecret = system.getOrThrow(AppSystemProp.STRIPE_WEBHOOK_SECRET)
                const webhook = stripe.webhooks.constructEvent(payload, signature, webhookSecret)

                switch (webhook.type) {
                    case 'checkout.session.completed': {
                        const session = webhook.data.object
                        if (isNil(session.metadata)) break

                        // Marketplace brain purchase (MR-14b). Access is granted
                        // HERE and only here — never optimistically at checkout
                        // creation — so a buyer gets access exactly when Stripe
                        // says they're good for it.
                        const purchase = brainPurchaseMetadata(session.metadata)
                        if (!isNil(purchase)) {
                            await brainPurchaseService(request.log).grantAccess({
                                ...purchase,
                                stripeSubscriptionId: typeof session.subscription === 'string'
                                    ? session.subscription
                                    : null,
                            })
                            break
                        }

                        if (session.metadata.type === FloByteStripeCheckoutType.AI_CREDIT_PAYMENT) {
                            const platformId = session.metadata.platformId as string
                            const intent = await stripe.paymentIntents.retrieve(session.payment_intent as string)
                            const amountInUsd = intent.amount / 100
                            await floByteAiCreditsService(request.log).aiCreditsPaymentSucceeded(
                                platformId,
                                amountInUsd,
                                FloByteStripeCheckoutType.AI_CREDIT_PAYMENT,
                            )
                        }

                        if (session.metadata.type === FloByteStripeCheckoutType.WEB_SEARCH_CREDIT_PAYMENT) {
                            const platformId = session.metadata.platformId as string
                            const intent = await stripe.paymentIntents.retrieve(session.payment_intent as string)
                            const amountInUsd = intent.amount / 100
                            const searchCount = Math.floor(amountInUsd * (1000 / FLOBYTE_PRICING.webSearchCostPer1000))
                            await floByteWebSearchCreditsService(request.log).addPurchasedSearches(platformId, searchCount)
                        }

                        if (session.metadata.type === FloByteStripeCheckoutType.SMS_CREDIT_PAYMENT) {
                            const platformId = session.metadata.platformId as string
                            const intent = await stripe.paymentIntents.retrieve(session.payment_intent as string)
                            const amountInUsd = intent.amount / 100
                            const smsCount = Math.floor(amountInUsd * (1000 / FLOBYTE_PRICING.smsCreditsCostPer1000))
                            await floByteSmsCreditsService(request.log).addPurchasedCredits(platformId, smsCount)
                        }

                        if (session.metadata.type === FloByteStripeCheckoutType.VOICE_MINUTE_PAYMENT) {
                            const platformId = session.metadata.platformId as string
                            const intent = await stripe.paymentIntents.retrieve(session.payment_intent as string)
                            const amountInUsd = intent.amount / 100
                            const minutes = Math.floor(amountInUsd * (100 / FLOBYTE_PRICING.voiceMinutesCostPer100))
                            await floByteVoiceMinutesCreditsService(request.log).addPurchasedMinutes(platformId, minutes)
                        }

                        if (session.metadata.type === FloByteStripeCheckoutType.MEETING_MINUTE_PAYMENT) {
                            const platformId = session.metadata.platformId as string
                            const intent = await stripe.paymentIntents.retrieve(session.payment_intent as string)
                            const amountInUsd = intent.amount / 100
                            const minutes = Math.floor(amountInUsd * (100 / FLOBYTE_PRICING.meetingMinutesCostPer100))
                            await floByteMeetingMinutesCreditsService(request.log).addPurchasedMinutes(platformId, minutes)
                        }

                        if (session.metadata.type === FloByteStripeCheckoutType.AI_CREDIT_AUTO_TOP_UP) {
                            const setupIntent = await stripe.setupIntents.retrieve(session.setup_intent as string)
                            const paymentMethodId = setupIntent.payment_method as string
                            const platformId = session.metadata.platformId as string
                            await floByteAiCreditsService(request.log).handleAutoTopUpCheckoutSessionCompleted(platformId, paymentMethodId)
                        }
                        break
                    }

                    case 'invoice.paid': {
                        const invoice = webhook.data.object
                        if (isNil(invoice.metadata)) break

                        if (invoice.metadata.type === FloByteStripeCheckoutType.AI_CREDIT_AUTO_TOP_UP) {
                            const platformId = invoice.metadata.platformId as string
                            const amountInUsd = invoice.amount_paid / 100
                            await floByteAiCreditsService(request.log).aiCreditsPaymentSucceeded(
                                platformId,
                                amountInUsd,
                                FloByteStripeCheckoutType.AI_CREDIT_AUTO_TOP_UP,
                            )
                        }
                        break
                    }

                    case 'customer.subscription.deleted':
                    case 'customer.subscription.created':
                    case 'customer.subscription.updated': {
                        const subscription = webhook.data.object as Stripe.Subscription

                        // A brain-purchase subscription is NOT a platform plan —
                        // it has no platformId in its metadata, and letting it
                        // fall through to the plan logic below would corrupt the
                        // buyer's actual plan. Handle and stop.
                        const brainPurchase = brainPurchaseMetadata(subscription.metadata)
                        if (!isNil(brainPurchase)) {
                            if (webhook.type === 'customer.subscription.deleted') {
                                await brainPurchaseService(request.log)
                                    .revokeByStripeSubscriptionId(subscription.id)
                            }
                            break
                        }

                        const platformId = subscription.metadata.platformId as string

                        const { startDate, endDate, cancelDate } = await floByteStripeService(request.log).getSubscriptionCycleDates(subscription)

                        const extraActiveFlows = subscription.items.data.find(
                            item => item.price.id === FLOBYTE_ACTIVE_FLOWS_PRICE_ID,
                        )?.quantity ?? 0

                        // Look up plan definition by Stripe price ID; fall back to hardcoded free plan
                        const addonPriceIds = new Set([FLOBYTE_ACTIVE_FLOWS_PRICE_ID, FLOBYTE_PHONE_NUMBERS_PRICE_ID].filter(Boolean))
                        const basePriceIds = subscription.items.data
                            .map(item => item.price.id)
                            .filter(id => !addonPriceIds.has(id))
                        let planDef = null
                        for (const priceId of basePriceIds) {
                            planDef = await floBytePlanDefinitionService.findByPriceId(priceId)
                            if (!isNil(planDef)) break
                        }
                        // Cast through `any` because FloBytePlanDefinition has fields
                        // that PlatformPlanLimits doesn't (e.g. featuresDescription,
                        // monthlyPrice, yearlyPrice). The mismatch is pre-existing —
                        // floByteBillingService.update() ignores the extra keys at
                        // runtime via `Object.fromEntries(Object.entries(...))`.
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        const newLimits: any = { ...(planDef ?? FLOBYTE_FREE_PLAN) }

                        if (webhook.type === 'customer.subscription.deleted') {
                            if (!isNil(planDef)) {
                                await floByteBillingService(request.log).update({
                                    ...newLimits,
                                    platformId,
                                    plan: planDef.name,
                                    stripeSubscriptionStatus: ApSubscriptionStatus.CANCELED,
                                    stripeSubscriptionId: undefined,
                                    stripeSubscriptionStartDate: undefined,
                                    stripeSubscriptionEndDate: undefined,
                                    stripeSubscriptionCancelDate: undefined,
                                })
                            }
                            else {
                                await floByteBillingService(request.log).update({
                                    platformId,
                                    stripeSubscriptionStatus: ApSubscriptionStatus.CANCELED,
                                    stripeSubscriptionId: undefined,
                                    stripeSubscriptionStartDate: undefined,
                                    stripeSubscriptionEndDate: undefined,
                                    stripeSubscriptionCancelDate: undefined,
                                })
                            }
                            break
                        }

                        // Addon-only subscription (no base plan price) — only update subscription metadata
                        if (isNil(planDef)) {
                            await floByteBillingService(request.log).update({
                                platformId,
                                stripeSubscriptionId: subscription.id,
                                stripeSubscriptionStatus: subscription.status as ApSubscriptionStatus,
                                stripeSubscriptionStartDate: startDate,
                                stripeSubscriptionEndDate: endDate,
                                stripeSubscriptionCancelDate: cancelDate,
                            })
                            break
                        }

                        if (extraActiveFlows > 0) {
                            newLimits.activeFlowsLimit = (newLimits.activeFlowsLimit ?? 0) + extraActiveFlows
                        }

                        await floByteBillingService(request.log).update({
                            ...newLimits,
                            platformId,
                            plan: planDef.name,
                            stripeSubscriptionId: subscription.id,
                            stripeSubscriptionStatus: subscription.status as ApSubscriptionStatus,
                            stripeSubscriptionStartDate: startDate,
                            stripeSubscriptionEndDate: endDate,
                            stripeSubscriptionCancelDate: cancelDate,
                        })
                        break
                    }

                    case 'identity.verification_session.verified': {
                        const session = webhook.data.object as Stripe.Identity.VerificationSession
                        const platformId = session.metadata?.platformId
                        if (!platformId) {
                            request.log.warn({ sessionId: session.id }, 'identity verified webhook missing platformId metadata')
                            break
                        }
                        const { stripeIdentityService } = await import('./stripe-identity.service')
                        await stripeIdentityService(request.log).markVerified({
                            platformId,
                            sessionId: session.id,
                        })
                        break
                    }

                    default:
                        request.log.info(`Flobyte billing: unhandled webhook event type: ${webhook.type}`)
                        break
                }

                return await reply.status(StatusCodes.OK).send({ received: true })
            }
            catch (err) {
                request.log.error(err)
                request.log.warn('⚠️  Flobyte webhook signature verification failed.')
                exceptionHandler.handle(err, request.log)
                return reply.status(StatusCodes.BAD_REQUEST).send('Invalid webhook signature')
            }
        },
    )
}

const WebhookRequest = {
    config: {
        security: securityAccess.public(),
        rawBody: true,
    },
}
