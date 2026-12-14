import { WorkerSystemProp } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    apId,
    BRAIN_PURCHASE_CHECKOUT_TYPE,
    BrainCheckoutResponse,
    BrainSubscription,
    chargesMonthly,
    ErrorCode,
    isBrainPaid,
    isNil,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import Stripe from 'stripe'
import { brainRepository } from '../brain/brain-service'
import { MemoryFeature } from '../chatbot/agent-memory/billing/memory-entitlements'
import { memoryQuotaService } from '../chatbot/agent-memory/billing/memory-quota.service'
import { repoFactory } from '../core/db/repo-factory'
import { floBytePlanRepo } from '../flobyte/billing/billing.service'
import { floByteStripeService } from '../flobyte/billing/stripe.service'
import { system } from '../helper/system/system'
import { BrainSubscriptionEntity } from './brain-usage-entity'

export const brainSubscriptionRepository = repoFactory<BrainSubscription>(BrainSubscriptionEntity)

const frontendUrl = system.get(WorkerSystemProp.FRONTEND_URL)

/**
 * Buying access to a paid brain (MR-14b).
 *
 * The key design decision: **access is OUR record, not Stripe's.** A buyer's
 * entitlement is an active `brain_subscription` row, granted when Stripe
 * confirms checkout. We never call Stripe to answer "can this buyer use this
 * brain?" — that's on the hot path of every tools/call, and a Stripe outage
 * must not lock a paying customer out of a brain they already bought.
 *
 * How a buyer pays depends on how the seller priced it:
 *
 *   monthly fee (SUBSCRIPTION/HYBRID) → a Stripe subscription. Stripe owns the
 *       recurring charge, renewals, and dunning.
 *   metered only (METERED)            → nothing to charge up front, so checkout
 *       runs in `setup` mode: capture a payment method now, invoice the actual
 *       usage monthly at settlement (see buyer-billing.service).
 */
export const brainPurchaseService = (log: FastifyBaseLogger) => ({
    /** Is this buyer entitled to this brain right now? Hot path — one indexed read. */
    async hasActiveSubscription({ brainId, buyerProjectId }: { brainId: string, buyerProjectId: string }): Promise<boolean> {
        const sub = await brainSubscriptionRepository().findOneBy({ brainId, buyerProjectId })
        return !isNil(sub) && sub.active
    },

    async listForBuyer(buyerProjectId: string): Promise<BrainSubscription[]> {
        return brainSubscriptionRepository().findBy({ buyerProjectId })
    },

    /**
     * Brain ids this buyer is currently entitled to by PURCHASE (MR-16). The
     * federation router's purchased-set: same active-subscription record the
     * per-brain hot path reads, listed instead of point-checked, so one MeshKey
     * can fan a query across everything it has bought.
     */
    async listActiveBrainIds({ buyerProjectId }: { buyerProjectId: string }): Promise<string[]> {
        const subs = await brainSubscriptionRepository().findBy({ buyerProjectId, active: true })
        return subs.map((sub) => sub.brainId)
    },

    /**
     * Start a purchase. Returns a Stripe Checkout URL, or tells the caller they
     * already have access (buying twice is a support ticket, not a feature).
     */
    async createCheckout(args: {
        brainId: string
        buyerProjectId: string
        buyerPlatformId: string
        successPath?: string
        cancelPath?: string
    }): Promise<BrainCheckoutResponse> {
        const { brainId, buyerProjectId, buyerPlatformId } = args
        const brain = await brainRepository().findOneBy({ id: brainId })
        if (isNil(brain)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'brain', entityId: brainId },
            })
        }
        if (!isBrainPaid(brain.pricingModel)) {
            // Free brains need no purchase — a MeshKey is enough.
            return { checkoutUrl: null, alreadyEntitled: true }
        }
        if (brain.projectId === buyerProjectId) {
            // You already own it.
            return { checkoutUrl: null, alreadyEntitled: true }
        }
        const already = await brainPurchaseService(log).hasActiveSubscription({ brainId, buyerProjectId })
        if (already) {
            return { checkoutUrl: null, alreadyEntitled: true }
        }

        // NOTE: purchasing is deliberately NOT gated on a MemMesh subscription
        // feature. Buying a brain is a transaction between the buyer and the
        // SELLER; what the buyer gets is governed by those terms, not by which
        // MemMesh plan they happen to be on. A buyer on the Free tier can buy a
        // brain, mint a MeshKey, and consume exactly what they paid for.
        //
        // (`memory.mesh_router` gates running your OWN hosted Router over your OWN
        // memory — a different product, correctly still gated in buildServer.)

        const stripe = floByteStripeService(log).getStripe()
        if (isNil(stripe)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'Stripe is not configured; brains cannot be purchased.' },
            })
        }

        // The buyer pays with the Stripe customer their platform already has.
        const plan = await floBytePlanRepo().findOneBy({ platformId: buyerPlatformId })
        const customerId = plan?.stripeCustomerId
        if (isNil(customerId)) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'No billing account found. Set up billing before purchasing a brain.' },
            })
        }

        const successUrl = `${frontendUrl}${args.successPath ?? '/agent-memory/catalog?purchase=success'}`
        const cancelUrl = `${frontendUrl}${args.cancelPath ?? '/agent-memory/catalog?purchase=cancelled'}`
        const metadata = {
            type: BRAIN_PURCHASE_CHECKOUT_TYPE,
            brainId: brain.id,
            buyerProjectId,
            sellerProjectId: brain.projectId,
        }

        const session = chargesMonthly(brain.pricingModel)
            ? await stripe.checkout.sessions.create({
                mode: 'subscription',
                customer: customerId,
                line_items: [{
                    price_data: {
                        currency: 'usd',
                        product_data: { name: `Brain access — ${brain.name}` },
                        unit_amount: brain.monthlyPriceCents ?? 0,
                        recurring: { interval: 'month' },
                    },
                    quantity: 1,
                }],
                subscription_data: { metadata },
                metadata,
                success_url: successUrl,
                cancel_url: cancelUrl,
            })
            // Metered-only: nothing to charge today. Capture a card so we can
            // invoice the usage at settlement.
            : await stripe.checkout.sessions.create({
                mode: 'setup',
                customer: customerId,
                payment_method_types: ['card'],
                metadata,
                success_url: successUrl,
                cancel_url: cancelUrl,
            })

        log.info({ brainId, buyerProjectId, mode: session.mode }, 'Created brain purchase checkout session')
        return { checkoutUrl: session.url, alreadyEntitled: false }
    },

    /**
     * Grant access. Called from the Stripe webhook on
     * `checkout.session.completed` — i.e. only once Stripe says the buyer is
     * good for it. Upsert, because a buyer who cancelled and re-bought should
     * reactivate the same row rather than collide with the unique index.
     */
    async grantAccess(args: {
        brainId: string
        sellerProjectId: string
        buyerProjectId: string
        stripeSubscriptionId?: string | null
    }): Promise<void> {
        const { brainId, sellerProjectId, buyerProjectId, stripeSubscriptionId } = args
        const existing = await brainSubscriptionRepository().findOneBy({ brainId, buyerProjectId })
        if (isNil(existing)) {
            await brainSubscriptionRepository().save({
                id: apId(),
                brainId,
                sellerProjectId,
                buyerProjectId,
                active: true,
                canceledAt: null,
                stripeSubscriptionId: stripeSubscriptionId ?? null,
            })
        }
        else {
            await brainSubscriptionRepository().update(
                { id: existing.id },
                {
                    active: true,
                    canceledAt: null,
                    stripeSubscriptionId: stripeSubscriptionId ?? existing.stripeSubscriptionId ?? null,
                },
            )
        }
        log.info({ brainId, buyerProjectId }, 'Granted brain access after successful checkout')
    },

    /**
     * Revoke access when the Stripe subscription ends. Soft — we keep the row so
     * the settlement history and the "you used to have this" story survive.
     */
    async revokeByStripeSubscriptionId(stripeSubscriptionId: string): Promise<void> {
        const existing = await brainSubscriptionRepository().findOneBy({ stripeSubscriptionId })
        if (isNil(existing)) {
            log.warn({ stripeSubscriptionId }, 'subscription.deleted for an unknown brain subscription; ignoring')
            return
        }
        await brainSubscriptionRepository().update(
            { id: existing.id },
            { active: false, canceledAt: new Date().toISOString() },
        )
        log.info(
            { brainId: existing.brainId, buyerProjectId: existing.buyerProjectId },
            'Revoked brain access — Stripe subscription ended',
        )
    },

    /** Buyer-initiated cancel. Cancels at Stripe too, when there's a sub to cancel. */
    async cancel({ brainId, buyerProjectId }: { brainId: string, buyerProjectId: string }): Promise<void> {
        const existing = await brainSubscriptionRepository().findOneBy({ brainId, buyerProjectId })
        if (isNil(existing)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'brain_subscription', entityId: brainId },
            })
        }
        if (!isNil(existing.stripeSubscriptionId)) {
            const stripe = floByteStripeService(log).getStripe()
            if (!isNil(stripe)) {
                await stripe.subscriptions.cancel(existing.stripeSubscriptionId)
            }
        }
        await brainSubscriptionRepository().update(
            { id: existing.id },
            { active: false, canceledAt: new Date().toISOString() },
        )
        // NOTE: metered usage already accrued this period is still owed, and is
        // invoiced at the next settlement. Cancelling stops future access, it
        // does not erase what you already consumed.
    },
})

/** Pull our purchase metadata off a Stripe object, if it is one of ours. */
export function brainPurchaseMetadata(
    metadata: Stripe.Metadata | null | undefined,
): { brainId: string, buyerProjectId: string, sellerProjectId: string } | null {
    if (isNil(metadata) || metadata.type !== BRAIN_PURCHASE_CHECKOUT_TYPE) {
        return null
    }
    const { brainId, buyerProjectId, sellerProjectId } = metadata
    if (!brainId || !buyerProjectId || !sellerProjectId) {
        return null
    }
    return { brainId, buyerProjectId, sellerProjectId }
}
