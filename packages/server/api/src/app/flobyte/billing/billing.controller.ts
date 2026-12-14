import { CreateAICreditCheckoutSessionParamsSchema, CreateCheckoutSessionParamsSchema, CreatePlanCheckoutSessionParamsSchema, CreateSmsCreditCheckoutSessionParamsSchema, CreateVoiceMinuteCheckoutSessionParamsSchema, CreateWebSearchCreditCheckoutSessionParamsSchema, UpdateActiveFlowsAddonParamsSchema, UpdateAICreditsAutoTopUpParamsSchema } from './billing.types'
import { securityAccess } from '@activepieces/server-shared'
import { ActivepiecesError, assertNotNullOrUndefined, ErrorCode, isNil, PlatformBillingInformation, PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { platformService } from '../../platform/platform.service'
import { FLOBYTE_FREE_PLAN, FLOBYTE_PRICING } from './billing.config'
import { floByteAiCreditsService } from './ai-credits.service'
import { floByteBillingService } from './billing.service'
import { floBytePlanDefinitionService } from './plan-definition.service'
import { floByteStripeService } from './stripe.service'
import { stripeIdentityService } from './stripe-identity.service'
import { lagoBillingBridge } from './lago-billing-bridge.service'
import { userService } from '../../user/user-service'

export const floByteBillingController: FastifyPluginAsyncTypebox = async (fastify) => {

    /**
     * Identity verification — Stripe Identity gate for outbound calling.
     * GET /identity/status returns { verified, verifiedAt, sessionId }.
     * POST /identity/start creates a verification session and returns
     * the hosted URL the operator visits in a popup. Webhook completes
     * the loop and flips identityVerifiedAt.
     */
    fastify.get('/identity/status', IdentityStatusRequest, async (request) => {
        return stripeIdentityService(request.log).getStatus(request.principal.platform.id)
    })

    fastify.post('/identity/start', IdentityStartRequest, async (request) => {
        return stripeIdentityService(request.log).startSession({
            platformId: request.principal.platform.id,
        })
    })

    fastify.get('/info', InfoRequest, async (request) => {
        const platform = await platformService.getOneOrThrow(request.principal.platform.id)
        const [plan, usage] = await Promise.all([
            floByteBillingService(request.log).getOrCreateForPlatform(platform.id),
            floByteBillingService(request.log).getUsage(platform.id),
        ])

        const { stripeSubscriptionCancelDate: cancelAt } = plan
        const { endDate: nextBillingDate } = await floByteBillingService(request.log).getBillingDates(plan)
        const nextBillingAmount = await floByteBillingService(request.log).getNextBillingAmount({
            subscriptionId: plan.stripeSubscriptionId,
        })

        const response: PlatformBillingInformation = {
            plan,
            usage,
            nextBillingAmount,
            nextBillingDate,
            cancelAt,
        }
        return response
    })

    fastify.post('/portal', PortalRequest, async (request, reply) => {
        const plan = await floByteBillingService(request.log).getOrCreateForPlatform(request.principal.platform.id)
        if (isNil(plan.stripeCustomerId)) {
            return reply.status(StatusCodes.BAD_REQUEST).send({
                code: 'STRIPE_NOT_CONFIGURED',
                message: 'No Stripe customer is associated with this platform. Contact support.',
            })
        }
        try {
            return await floByteStripeService(request.log).createPortalSessionUrl(plan.stripeCustomerId)
        }
        catch (error: unknown) {
            const stripeError = error as { type?: string, message?: string }
            request.log.error({ error: stripeError, stripeCustomerId: plan.stripeCustomerId }, 'Failed to create Stripe billing portal session')
            return reply.status(StatusCodes.BAD_REQUEST).send({
                code: 'STRIPE_PORTAL_ERROR',
                message: stripeError.message ?? 'Failed to create billing portal session. The Stripe billing portal may not be configured.',
            })
        }
    })

    /**
     * Lago customer portal. Self-heals: if the platform doesn't have
     * a Lago customer yet (created before the provisioning hook
     * landed, or Lago was down at platform creation time), we
     * provision it inline and retry. Idempotent — Lago's
     * customers.upsert is safe to call repeatedly.
     */
    fastify.get('/lago-portal', PortalRequest, async (request, reply) => {
        const platformId = request.principal.platform.id
        const bridge = lagoBillingBridge(request.log)
        let url = await bridge.getCustomerPortalUrlForPlatform(platformId)
        if (isNil(url)) {
            // Customer not in Lago yet — provision then retry.
            request.log.info({ platformId }, 'lago-portal: customer not found, auto-provisioning')
            try {
                const platform = await platformService.getOneOrThrow(platformId)
                const owner = await userService.getMetaInformation({ id: platform.ownerId })
                const plan = await floByteBillingService(request.log).getOrCreateForPlatform(platformId)
                if (owner) {
                    await bridge.provisionFromInitialPlan({
                        platformId,
                        owner,
                        planName: plan.plan,
                        stripeCustomerId: plan.stripeCustomerId,
                    })
                    url = await bridge.getCustomerPortalUrlForPlatform(platformId)
                }
            }
            catch (err) {
                request.log.error({ err, platformId }, 'lago-portal auto-provision failed')
            }
        }
        if (isNil(url)) {
            return reply.status(StatusCodes.NOT_FOUND).send({
                code: 'LAGO_PORTAL_UNAVAILABLE',
                message: 'Lago portal is unavailable for this platform.',
            })
        }
        return { url }
    })

    /**
     * Lago wallet top-up — replaces per-metric Stripe checkout flows
     * when Lago is enabled. Same self-heal: if customer doesn't
     * exist, provision then retry.
     */
    fastify.post('/lago-buy-credits', LagoBuyCreditsRequest, async (request, reply) => {
        const platformId = request.principal.platform.id
        const bridge = lagoBillingBridge(request.log)
        let email = await bridge.resolveEmail(platformId)
        if (isNil(email)) {
            return reply.status(StatusCodes.BAD_REQUEST).send({
                code: 'NO_EMAIL_FOR_PLATFORM',
                message: 'Cannot resolve owner email for this platform.',
            })
        }
        const tryBuy = async () => bridge.buyCredits({
            email: email!,
            walletName: request.body.walletName as ('AI Credits' | 'Voice Minutes' | 'SMS Credits' | 'Web Searches' | 'Meeting Minutes'),
            paidCredits: String(request.body.paidCredits),
        })
        let ok = await tryBuy()
        if (!ok) {
            // Most common reason: customer not in Lago. Provision + retry.
            request.log.info({ platformId }, 'lago-buy-credits: first attempt failed, auto-provisioning + retry')
            try {
                const platform = await platformService.getOneOrThrow(platformId)
                const owner = await userService.getMetaInformation({ id: platform.ownerId })
                const plan = await floByteBillingService(request.log).getOrCreateForPlatform(platformId)
                if (owner) {
                    await bridge.provisionFromInitialPlan({
                        platformId,
                        owner,
                        planName: plan.plan,
                        stripeCustomerId: plan.stripeCustomerId,
                    })
                    ok = await tryBuy()
                }
            }
            catch (err) {
                request.log.error({ err, platformId }, 'lago-buy-credits auto-provision failed')
            }
        }
        if (!ok) {
            return reply.status(StatusCodes.BAD_REQUEST).send({
                code: 'LAGO_WALLET_TOPUP_FAILED',
                message: 'Wallet top-up failed. Check the customer has a payment method on file.',
            })
        }
        return { success: true }
    })

    fastify.post('/create-checkout-session', CreateCheckoutSessionRequest, async (request) => {
        const { stripeCustomerId: customerId, ...plan } = await floByteBillingService(request.log).getOrCreateForPlatform(request.principal.platform.id)
        assertNotNullOrUndefined(customerId, 'Stripe customer id is not set')

        const { newActiveFlowsLimit } = request.body
        const baseActiveFlowsLimit = FLOBYTE_FREE_PLAN.activeFlowsLimit ?? 0
        const extraActiveFlows = Math.max(0, newActiveFlowsLimit - baseActiveFlowsLimit)

        return floByteStripeService(request.log).createNewSubscriptionCheckoutSession({
            platformId: plan.platformId,
            customerId,
            extraActiveFlows,
        })
    })

    fastify.post('/update-active-flows-addon', UpdateActiveFlowsAddonRequest, async (request) => {
        const { stripeCustomerId: customerId, ...plan } = await floByteBillingService(request.log).getOrCreateForPlatform(request.principal.platform.id)
        assertNotNullOrUndefined(customerId, 'Stripe customer id is not set')

        const { newActiveFlowsLimit } = request.body
        const baseActiveFlowsLimit = FLOBYTE_FREE_PLAN.activeFlowsLimit ?? 0
        const currentActiveFlowsLimit = plan.activeFlowsLimit ?? 0
        const extraActiveFlows = Math.max(0, newActiveFlowsLimit - baseActiveFlowsLimit)
        const isFreeDowngrade = newActiveFlowsLimit === baseActiveFlowsLimit
        const isUpgrade = newActiveFlowsLimit > currentActiveFlowsLimit

        assertNotNullOrUndefined(plan.stripeSubscriptionId, 'Subscription does not exist')

        return floByteStripeService(request.log).handleSubscriptionUpdate({
            subscriptionId: plan.stripeSubscriptionId,
            extraActiveFlows,
            isUpgrade,
            isFreeDowngrade,
        })
    })

    fastify.post('/ai-credits/create-checkout-session', CreateAICreditCheckoutSessionRequest, async (request) => {
        return floByteAiCreditsService(request.log).initializeStripeAiCreditsPayment(
            request.principal.platform.id,
            request.body,
        )
    })

    fastify.post('/web-searches/create-checkout-session', CreateWebSearchCreditCheckoutSessionRequest, async (request) => {
        const { stripeCustomerId: customerId, ...plan } = await floByteBillingService(request.log).getOrCreateForPlatform(request.principal.platform.id)
        assertNotNullOrUndefined(customerId, 'Stripe customer id is not set')

        const { webSearches } = request.body
        const amountInUsd = (webSearches / 1000) * FLOBYTE_PRICING.webSearchCostPer1000

        const stripeCheckoutUrl = await floByteStripeService(request.log).createNewWebSearchCreditPaymentCheckoutSession({
            customerId,
            platformId: plan.platformId,
            amountInUsd,
        })
        return { stripeCheckoutUrl }
    })

    fastify.post('/sms-credits/create-checkout-session', CreateSmsCreditCheckoutSessionRequest, async (request) => {
        const { stripeCustomerId: customerId, ...plan } = await floByteBillingService(request.log).getOrCreateForPlatform(request.principal.platform.id)
        assertNotNullOrUndefined(customerId, 'Stripe customer id is not set')

        const { smsCredits } = request.body
        const amountInUsd = (smsCredits / 1000) * FLOBYTE_PRICING.smsCreditsCostPer1000

        const stripeCheckoutUrl = await floByteStripeService(request.log).createNewSmsCreditPaymentCheckoutSession({
            customerId,
            platformId: plan.platformId,
            amountInUsd,
        })
        return { stripeCheckoutUrl }
    })

    fastify.post('/voice-minutes/create-checkout-session', CreateVoiceMinuteCheckoutSessionRequest, async (request) => {
        const { stripeCustomerId: customerId, ...plan } = await floByteBillingService(request.log).getOrCreateForPlatform(request.principal.platform.id)
        assertNotNullOrUndefined(customerId, 'Stripe customer id is not set')

        const { voiceMinutes } = request.body
        const amountInUsd = (voiceMinutes / 100) * FLOBYTE_PRICING.voiceMinutesCostPer100

        const stripeCheckoutUrl = await floByteStripeService(request.log).createNewVoiceMinutePaymentCheckoutSession({
            customerId,
            platformId: plan.platformId,
            amountInUsd,
        })
        return { stripeCheckoutUrl }
    })

    fastify.post('/ai-credits/auto-topup', UpdateAICreditsAutoTopUpRequest, async (request) => {
        return floByteAiCreditsService(request.log).updateAutoTopUp(
            request.principal.platform.id,
            request.body,
        )
    })

    fastify.post('/plan-checkout', CreatePlanCheckoutSessionRequest, async (request) => {
        const plan = await floByteBillingService(request.log).getOrCreateForPlatform(request.principal.platform.id)
        assertNotNullOrUndefined(plan.stripeCustomerId, 'Stripe customer id is not set')

        const { planDefinitionId, billingCycle } = request.body
        const planDef = await floBytePlanDefinitionService.getById(planDefinitionId)

        if (planDef.contactUsForPricing) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'This plan requires contacting sales' },
            })
        }

        const priceId = billingCycle === 'monthly' ? planDef.stripeMonthlyPriceId : planDef.stripeYearlyPriceId
        if (isNil(priceId)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: `No ${billingCycle} price configured for this plan` },
            })
        }

        if (isNil(plan.stripeSubscriptionId)) {
            const stripeCheckoutUrl = await floByteStripeService(request.log).createPlanCheckoutSession({
                customerId: plan.stripeCustomerId,
                platformId: plan.platformId,
                priceId,
            })
            return { stripeCheckoutUrl }
        }

        const redirectUrl = await floByteStripeService(request.log).handlePlanChange({
            subscriptionId: plan.stripeSubscriptionId,
            newPriceId: priceId,
        })
        return { redirectUrl }
    })
}

const InfoRequest = {
    schema: {
        response: {
            [StatusCodes.OK]: PlatformBillingInformation,
        },
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const IdentityStatusRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const IdentityStartRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const PortalRequest = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const LagoBuyCreditsRequest = {
    schema: {
        body: Type.Object({
            walletName: Type.Union([
                Type.Literal('AI Credits'),
                Type.Literal('Voice Minutes'),
                Type.Literal('SMS Credits'),
                Type.Literal('Web Searches'),
                Type.Literal('Meeting Minutes'),
            ]),
            paidCredits: Type.Number({ minimum: 1 }),
        }),
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const CreateCheckoutSessionRequest = {
    schema: {
        body: CreateCheckoutSessionParamsSchema,
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const UpdateActiveFlowsAddonRequest = {
    schema: {
        body: UpdateActiveFlowsAddonParamsSchema,
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const CreateAICreditCheckoutSessionRequest = {
    schema: {
        body: CreateAICreditCheckoutSessionParamsSchema,
        response: {
            [StatusCodes.OK]: Type.Object({
                stripeCheckoutUrl: Type.String(),
            }),
        },
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const CreateWebSearchCreditCheckoutSessionRequest = {
    schema: {
        body: CreateWebSearchCreditCheckoutSessionParamsSchema,
        response: {
            [StatusCodes.OK]: Type.Object({
                stripeCheckoutUrl: Type.String(),
            }),
        },
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const CreateSmsCreditCheckoutSessionRequest = {
    schema: {
        body: CreateSmsCreditCheckoutSessionParamsSchema,
        response: {
            [StatusCodes.OK]: Type.Object({
                stripeCheckoutUrl: Type.String(),
            }),
        },
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const CreateVoiceMinuteCheckoutSessionRequest = {
    schema: {
        body: CreateVoiceMinuteCheckoutSessionParamsSchema,
        response: {
            [StatusCodes.OK]: Type.Object({
                stripeCheckoutUrl: Type.String(),
            }),
        },
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const CreatePlanCheckoutSessionRequest = {
    schema: {
        body: CreatePlanCheckoutSessionParamsSchema,
        response: {
            [StatusCodes.OK]: Type.Object({
                stripeCheckoutUrl: Type.Optional(Type.String()),
                redirectUrl: Type.Optional(Type.String()),
            }),
        },
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}

const UpdateAICreditsAutoTopUpRequest = {
    schema: {
        body: UpdateAICreditsAutoTopUpParamsSchema,
        response: {
            [StatusCodes.OK]: Type.Object({
                stripeCheckoutUrl: Type.Optional(Type.String()),
            }),
        },
    },
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
    },
}
