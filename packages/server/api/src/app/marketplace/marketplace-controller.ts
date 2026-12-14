import { AppSystemProp, ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    CreateBrainCheckoutRequest,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import Stripe from 'stripe'
import { In } from 'typeorm'
import { brainRepository } from '../brain/brain-service'
import { floByteStripeService } from '../flobyte/billing/stripe.service'
import { system } from '../helper/system/system'
import { brainPurchaseService } from './brain-purchase.service'
import { buyerBillingService } from './buyer-billing.service'
import { marketplaceSettingsService } from './marketplace-settings.service'
import { sellerAccountService } from './seller-account.service'
import { settlementService, startOfMonthUtc } from './settlement.service'

/**
 * The seller's control plane (MR-14), mounted at
 * /v1/projects/:projectId/seller-account.
 *
 * Note there is no "enter your bank details" route here, and there never will
 * be — that lives entirely inside Stripe's hosted Express onboarding. We only
 * ever hand the seller a link to it.
 */
export const sellerAccountController: FastifyPluginAsyncTypebox = async (app) => {
    // Start (or resume) Stripe-hosted onboarding. Safe to call repeatedly: it
    // reuses the existing Connect account and just mints a fresh link.
    app.post('/onboard', SellerWriteRoute, async (req) => {
        return sellerAccountService(req.log).startOnboarding({ projectId: req.projectId })
    })

    app.get('/status', SellerReadRoute, async (req) => {
        return sellerAccountService(req.log).getStatus(req.projectId)
    })

    // A link into the seller's own Stripe Express dashboard (payout history,
    // bank account, tax docs) — Stripe's UI, not ours.
    app.post('/dashboard-link', SellerWriteRoute, async (req) => {
        const url = await sellerAccountService(req.log).createDashboardLink(req.projectId)
        return { url }
    })

    app.get('/earnings', SellerReadRoute, async (req) => {
        return settlementService(req.log).earnings(req.projectId)
    })
}

/**
 * The buyer's control plane (MR-14b), mounted at
 * /v1/projects/:projectId/purchases.
 *
 * Buying is a Stripe Checkout redirect; access is granted by the webhook once
 * Stripe confirms, never optimistically here.
 */
export const brainPurchaseController: FastifyPluginAsyncTypebox = async (app) => {
    app.post('/:brainId/checkout', BuyerWriteRoute, async (req) => {
        return brainPurchaseService(req.log).createCheckout({
            brainId: req.params.brainId,
            buyerProjectId: req.projectId,
            buyerPlatformId: req.principal.platform.id,
            successPath: req.body?.successPath,
            cancelPath: req.body?.cancelPath,
        })
    })

    app.post('/:brainId/cancel', BuyerWriteRoute, async (req) => {
        await brainPurchaseService(req.log).cancel({
            brainId: req.params.brainId,
            buyerProjectId: req.projectId,
        })
        return { success: true }
    })

    // Everything this buyer is subscribed to, has been charged, and currently
    // owes for un-invoiced usage.
    app.get('/', BuyerReadRoute, async (req) => {
        const [subs, charges, settings] = await Promise.all([
            brainPurchaseService(req.log).listForBuyer(req.projectId),
            buyerBillingService(req.log).chargesForBuyer(req.projectId),
            marketplaceSettingsService.get(),
        ])
        const brains = subs.length > 0
            ? await brainRepository().findBy({ id: In(subs.map((s) => s.brainId)) })
            : []
        const currentPeriodOwedCents = await buyerBillingService(req.log)
            .currentPeriodOwedCents(req.projectId, startOfMonthUtc(new Date()))

        return {
            subscriptions: subs.map((sub) => {
                const brain = brains.find((b) => b.id === sub.brainId)
                return {
                    brainId: sub.brainId,
                    brainExternalId: brain?.externalId ?? '',
                    brainName: brain?.name ?? '',
                    active: sub.active,
                    stripeSubscriptionId: sub.stripeSubscriptionId,
                }
            }),
            charges,
            currentPeriodOwedCents,
            currency: settings.currency,
        }
    })
}

/**
 * Stripe **Connect** webhook — a separate endpoint from the platform-account
 * webhook (/v1/stripe-billing), because Connect events are signed with a
 * different secret. `account.updated` is what flips a seller from ONBOARDING to
 * ACTIVE once Stripe is satisfied; without it, a seller who finishes onboarding
 * would stay unpayable until someone poked the API.
 */
export const stripeConnectWebhookController: FastifyPluginAsyncTypebox = async (app) => {
    app.post('/', {
        config: { rawBody: true, security: securityAccess.public() },
        schema: { tags: ['marketplace'], body: Type.Unknown() },
    }, async (req, reply) => {
        const stripe = floByteStripeService(req.log).getStripe()
        const secret = system.get(AppSystemProp.STRIPE_CONNECT_WEBHOOK_SECRET)
        const signature = req.headers['stripe-signature']

        if (!stripe || !secret || typeof signature !== 'string') {
            return reply.status(400).send({ error: 'Stripe Connect webhooks are not configured' })
        }

        let event: Stripe.Event
        try {
            event = stripe.webhooks.constructEvent(
                req.rawBody as string | Buffer,
                signature,
                secret,
            )
        }
        catch (err) {
            // An unverifiable signature is the one thing we must never trust.
            req.log.warn({ err }, 'Rejected Stripe Connect webhook: bad signature')
            return reply.status(400).send({ error: 'Invalid signature' })
        }

        if (event.type === 'account.updated') {
            await sellerAccountService(req.log).syncFromStripe(event.data.object as Stripe.Account)
        }
        return reply.status(200).send({ received: true })
    })
}

const SellerReadRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_BRAIN,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['marketplace'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const SellerWriteRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_BRAIN,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['marketplace'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const BuyerReadRoute = {
    ...SellerReadRoute,
    schema: {
        ...SellerReadRoute.schema,
        description: 'What this project has purchased, been charged, and currently owes',
    },
}

const BuyerWriteRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_BRAIN,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['marketplace'],
        description: 'Purchase or cancel access to a brain',
        params: Type.Object({ projectId: ApId, brainId: ApId }),
        body: Type.Optional(CreateBrainCheckoutRequest),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}
