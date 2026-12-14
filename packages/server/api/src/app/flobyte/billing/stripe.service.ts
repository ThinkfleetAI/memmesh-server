import { apDayjs, AppSystemProp, WorkerSystemProp } from '@activepieces/server-shared'
import { assertNotNullOrUndefined, ChargeableActionSlug, isNil, UserWithMetaInformation } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import Stripe from 'stripe'
import { system } from '../../helper/system/system'
import { FLOBYTE_ACTIVE_FLOWS_PRICE_ID, FLOBYTE_A2P_CAMPAIGN_MONTHLY_PRICE_ID, FLOBYTE_PHONE_NUMBERS_PRICE_ID } from './billing.config'
import { chargeableActionService } from './chargeable-action.service'

const frontendUrl = system.get(WorkerSystemProp.FRONTEND_URL)

export const floByteStripeService = (log: FastifyBaseLogger) => ({
    getStripe(): Stripe | undefined {
        const stripeEnabled = system.getBoolean(AppSystemProp.STRIPE_ENABLED)
        if (stripeEnabled === false) return undefined
        const stripeSecret = system.get(AppSystemProp.STRIPE_SECRET_KEY)
        if (isNil(stripeSecret) || stripeSecret.trim() === '') return undefined
        return new Stripe(stripeSecret, {
            apiVersion: '2025-05-28.basil',
        })
    },

    async createCustomer(user: UserWithMetaInformation, platformId: string): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const customer = await stripe.customers.create({
            email: user.email,
            name: `${user.firstName} ${user.lastName}`,
            description: `Platform ID: ${platformId}, user ${user.id}`,
            metadata: {
                platformId,
                customer_key: `fb_cus_key_${user.email}`,
            },
        })
        return customer.id
    },

    async createPortalSessionUrl(customerId: string): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const session = await stripe.billingPortal.sessions.create({
            customer: customerId,
            return_url: `${frontendUrl}/platform/setup/billing`,
        })
        return session.url
    },

    async createNewSubscriptionCheckoutSession(params: { customerId: string, platformId: string, extraActiveFlows?: number }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId, extraActiveFlows } = params
        const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = []

        if (!isNil(extraActiveFlows) && extraActiveFlows > 0) {
            lineItems.push({
                price: FLOBYTE_ACTIVE_FLOWS_PRICE_ID,
                quantity: extraActiveFlows,
            })
        }

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: lineItems,
            mode: 'subscription',
            subscription_data: {
                metadata: { platformId },
            },
            allow_promotion_codes: true,
            customer: customerId,
            success_url: `${frontendUrl}/platform/setup/billing/success?action=create`,
            cancel_url: `${frontendUrl}/platform/setup/billing/error`,
        })
        return session.url!
    },

    async handleSubscriptionUpdate(params: { subscriptionId: string, extraActiveFlows: number, isUpgrade: boolean, isFreeDowngrade: boolean }): Promise<string> {
        const { subscriptionId, extraActiveFlows, isUpgrade, isFreeDowngrade } = params
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const successUrl = `/platform/setup/billing/success?action=${isUpgrade ? 'upgrade' : 'downgrade'}`

        try {
            const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
                expand: ['items.data.price'],
            })

            const schedules = await stripe.subscriptionSchedules.list({
                customer: subscription.customer as string,
                limit: 10,
            })

            const activeSchedules = schedules.data.filter(s =>
                s.subscription === subscription.id ||
                s.status === 'active' ||
                s.status === 'not_started',
            )

            if (isUpgrade) {
                for (const schedule of activeSchedules) {
                    await stripe.subscriptionSchedules.release(schedule.id)
                }
                await updateSubscription({ stripe, subscription, extraActiveFlows })
                return successUrl
            }

            if (activeSchedules.length > 0) {
                await updateSubscriptionSchedule({ stripe, scheduleId: activeSchedules[0].id, subscription, log, extraActiveFlows, isFreeDowngrade })
                for (let i = 1; i < activeSchedules.length; i++) {
                    await stripe.subscriptionSchedules.release(activeSchedules[i].id)
                }
                return successUrl
            }

            await createSubscriptionSchedule({ stripe, subscription, log, extraActiveFlows, isFreeDowngrade })
            return successUrl
        }
        catch (error) {
            log.error({ error, subscriptionId }, 'Failed to handle subscription scheduling')
            return '/platform/setup/billing/error'
        }
    },

    async getSubscriptionCycleDates(subscription: Stripe.Subscription): Promise<{ startDate: number, endDate: number, cancelDate?: number }> {
        const defaultStartDate = apDayjs().startOf('month').unix()
        const defaultEndDate = apDayjs().endOf('month').unix()

        const item = subscription.items.data.find(i => i.price.id === FLOBYTE_ACTIVE_FLOWS_PRICE_ID)

        if (isNil(item)) {
            return { startDate: defaultStartDate, endDate: defaultEndDate, cancelDate: undefined }
        }

        return {
            startDate: item.current_period_start,
            endDate: item.current_period_end,
            cancelDate: subscription.cancel_at ?? undefined,
        }
    },

    async createNewAICreditPaymentCheckoutSession(params: { customerId: string, platformId: string, amountInUsd: number }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId, amountInUsd } = params
        const amountInCents = amountInUsd * 100

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: [{
                price_data: {
                    currency: 'usd',
                    product_data: { name: 'AI Credits Direct Purchase' },
                    unit_amount: amountInCents,
                },
                quantity: 1,
            }],
            mode: 'payment',
            metadata: {
                platformId,
                type: FloByteStripeCheckoutType.AI_CREDIT_PAYMENT,
            },
            invoice_creation: {
                enabled: true,
                invoice_data: {
                    metadata: {
                        platformId,
                        type: FloByteStripeCheckoutType.AI_CREDIT_PAYMENT,
                    },
                    description: 'AI Credits Purchase',
                },
            },
            allow_promotion_codes: true,
            customer: customerId,
            success_url: `${frontendUrl}/platform/setup/billing/success?action=ai-credit-payment`,
            cancel_url: `${frontendUrl}/platform/setup/billing/error`,
        })
        return session.url!
    },

    async createNewWebSearchCreditPaymentCheckoutSession(params: { customerId: string, platformId: string, amountInUsd: number }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId, amountInUsd } = params
        const amountInCents = amountInUsd * 100

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: [{
                price_data: {
                    currency: 'usd',
                    product_data: { name: 'Web Search Credits Purchase' },
                    unit_amount: amountInCents,
                },
                quantity: 1,
            }],
            mode: 'payment',
            metadata: {
                platformId,
                type: FloByteStripeCheckoutType.WEB_SEARCH_CREDIT_PAYMENT,
            },
            invoice_creation: {
                enabled: true,
                invoice_data: {
                    metadata: {
                        platformId,
                        type: FloByteStripeCheckoutType.WEB_SEARCH_CREDIT_PAYMENT,
                    },
                    description: 'Web Search Credits Purchase',
                },
            },
            allow_promotion_codes: true,
            customer: customerId,
            success_url: `${frontendUrl}/platform/setup/billing/success?action=web-search-credit-payment`,
            cancel_url: `${frontendUrl}/platform/setup/billing/error`,
        })
        return session.url!
    },

    async createNewSmsCreditPaymentCheckoutSession(params: { customerId: string, platformId: string, amountInUsd: number }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId, amountInUsd } = params
        const amountInCents = amountInUsd * 100

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: [{
                price_data: {
                    currency: 'usd',
                    product_data: { name: 'SMS Credits Purchase' },
                    unit_amount: amountInCents,
                },
                quantity: 1,
            }],
            mode: 'payment',
            metadata: {
                platformId,
                type: FloByteStripeCheckoutType.SMS_CREDIT_PAYMENT,
            },
            invoice_creation: {
                enabled: true,
                invoice_data: {
                    metadata: {
                        platformId,
                        type: FloByteStripeCheckoutType.SMS_CREDIT_PAYMENT,
                    },
                    description: 'SMS Credits Purchase',
                },
            },
            allow_promotion_codes: true,
            customer: customerId,
            success_url: `${frontendUrl}/platform/setup/billing/success?action=sms-credit-payment`,
            cancel_url: `${frontendUrl}/platform/setup/billing/error`,
        })
        return session.url!
    },

    async createNewVoiceMinutePaymentCheckoutSession(params: { customerId: string, platformId: string, amountInUsd: number }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId, amountInUsd } = params
        const amountInCents = amountInUsd * 100

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: [{
                price_data: {
                    currency: 'usd',
                    product_data: { name: 'Voice Minutes Purchase' },
                    unit_amount: amountInCents,
                },
                quantity: 1,
            }],
            mode: 'payment',
            metadata: {
                platformId,
                type: FloByteStripeCheckoutType.VOICE_MINUTE_PAYMENT,
            },
            invoice_creation: {
                enabled: true,
                invoice_data: {
                    metadata: {
                        platformId,
                        type: FloByteStripeCheckoutType.VOICE_MINUTE_PAYMENT,
                    },
                    description: 'Voice Minutes Purchase',
                },
            },
            allow_promotion_codes: true,
            customer: customerId,
            success_url: `${frontendUrl}/platform/setup/billing/success?action=voice-minute-payment`,
            cancel_url: `${frontendUrl}/platform/setup/billing/error`,
        })
        return session.url!
    },

    async createNewAICreditAutoTopUpCheckoutSession(params: { customerId: string, platformId: string }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId } = params
        const session = await stripe.checkout.sessions.create({
            mode: 'setup',
            payment_method_types: ['card'],
            customer: customerId,
            metadata: {
                platformId,
                type: FloByteStripeCheckoutType.AI_CREDIT_AUTO_TOP_UP,
            },
            success_url: `${frontendUrl}/platform/setup/billing/success?action=ai-credit-auto-topup`,
            cancel_url: `${frontendUrl}/platform/setup/billing/error`,
        })
        return session.url!
    },

    async createNewAICreditAutoTopUpInvoice(params: { customerId: string, platformId: string, amountInUsd: number, paymentMethod: string }): Promise<void> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId, amountInUsd, paymentMethod } = params
        const amountInCents = amountInUsd * 100

        const invoice = await stripe.invoices.create({
            customer: customerId,
            collection_method: 'charge_automatically',
            auto_advance: true,
            description: 'AI Credits Auto Top-Up',
            metadata: { platformId, type: FloByteStripeCheckoutType.AI_CREDIT_AUTO_TOP_UP },
        })
        assertNotNullOrUndefined(invoice.id, 'Invoice ID is undefined')

        await stripe.invoiceItems.create({
            customer: customerId,
            amount: amountInCents,
            currency: 'usd',
            invoice: invoice.id,
            description: 'AI Credits Auto Top-Up',
            metadata: { platformId, type: FloByteStripeCheckoutType.AI_CREDIT_AUTO_TOP_UP },
        })

        const finalized = await stripe.invoices.finalizeInvoice(invoice.id)
        assertNotNullOrUndefined(finalized.id, 'Finalized invoice ID is undefined')

        await stripe.invoices.pay(finalized.id, {
            off_session: true,
            payment_method: paymentMethod,
        })
    },

    async createPlanCheckoutSession(params: { customerId: string, platformId: string, priceId: string }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId, priceId } = params
        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: [{ price: priceId, quantity: 1 }],
            mode: 'subscription',
            subscription_data: {
                metadata: { platformId },
            },
            allow_promotion_codes: true,
            customer: customerId,
            success_url: `${frontendUrl}/platform/setup/billing/success?action=plan-change`,
            cancel_url: `${frontendUrl}/platform/setup/billing`,
        })
        return session.url!
    },

    async handlePlanChange(params: { subscriptionId: string, newPriceId: string }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')
        const { subscriptionId, newPriceId } = params

        const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
            expand: ['items.data.price'],
        })

        // Find the current plan price item (anything that isn't the active-flows addon)
        const currentPlanItem = subscription.items.data.find(
            i => i.price.id !== FLOBYTE_ACTIVE_FLOWS_PRICE_ID,
        )

        const items: Stripe.SubscriptionUpdateParams.Item[] = []
        if (currentPlanItem) {
            items.push({ id: currentPlanItem.id, price: newPriceId })
        }
        else {
            items.push({ price: newPriceId, quantity: 1 })
        }

        await stripe.subscriptions.update(subscriptionId, {
            items,
            proration_behavior: 'always_invoice',
        })

        return `${frontendUrl}/platform/setup/billing/success?action=plan-change`
    },

    async attachPaymentMethodToCustomer(paymentMethodId: string, customerId: string): Promise<void> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')
        await stripe.paymentMethods.attach(paymentMethodId, { customer: customerId })
    },

    async getPaymentMethod(customerId: string): Promise<string | null> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')
        const methods = await stripe.paymentMethods.list({ customer: customerId })
        return methods.data[0]?.id ?? null
    },

    async getAutoTopUpInvoicesTotalThisMonth(customerId: string, platformId: string): Promise<number> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const startOfMonth = apDayjs().startOf('month').unix()
        let totalCents = 0

        const invoices = stripe.invoices.list({
            customer: customerId,
            created: { gte: startOfMonth },
            status: 'paid',
            collection_method: 'charge_automatically',
            limit: 100,
        })

        for await (const invoice of invoices) {
            if (
                invoice.metadata?.platformId === platformId &&
                invoice.metadata?.type === FloByteStripeCheckoutType.AI_CREDIT_AUTO_TOP_UP
            ) {
                totalCents += invoice.amount_paid ?? 0
            }
        }

        return totalCents / 100
    },

    async createAddonSubscription(params: {
        customerId: string
        platformId: string
        items: { price: string, quantity: number }[]
    }): Promise<string> {
        const stripe = this.getStripe()
        assertNotNullOrUndefined(stripe, 'Stripe is not configured')

        const { customerId, platformId, items } = params
        const subscription = await stripe.subscriptions.create({
            customer: customerId,
            items,
            metadata: { platformId },
            payment_behavior: 'allow_incomplete',
        })

        log.info({ platformId, subscriptionId: subscription.id }, 'Auto-created Stripe subscription for addon billing')
        return subscription.id
    },

    async updatePhoneNumberSubscriptionQuantity(params: { subscriptionId: string, quantity: number }): Promise<void> {
        // Source the Stripe Price ID from chargeable_action first (super-admin
        // editable via the pricing page), fall back to the env var the platform
        // booted with. Returns null only if neither is set — no-op in that case.
        const priceId = await chargeableActionService(log).resolveStripePriceId(
            ChargeableActionSlug.PHONE_NUMBER_MONTHLY,
            FLOBYTE_PHONE_NUMBERS_PRICE_ID || undefined,
        )
        if (priceId === null) return

        const stripe = this.getStripe()
        if (isNil(stripe)) return

        const { subscriptionId, quantity } = params
        const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
            expand: ['items.data.price'],
        })

        const existing = subscription.items.data.find(i => i.price.id === priceId)
        const items: Stripe.SubscriptionUpdateParams.Item[] = []

        if (existing) {
            if (quantity > 0) {
                items.push({ id: existing.id, quantity })
            }
            else {
                items.push({ id: existing.id, deleted: true })
            }
        }
        else if (quantity > 0) {
            items.push({ price: priceId, quantity })
        }
        else {
            return // nothing to do
        }

        await stripe.subscriptions.update(subscriptionId, {
            items,
            proration_behavior: 'always_invoice',
        })

        log.info({ subscriptionId, quantity }, 'Updated phone number subscription quantity')
    },

    async chargeA2pOneTimeFee(params: { customerId: string, platformId: string, amountInUsd: number, description: string, paymentMethod: string }): Promise<void> {
        const stripe = this.getStripe()
        if (isNil(stripe)) return

        const { customerId, platformId, amountInUsd, description, paymentMethod } = params
        const amountInCents = Math.round(amountInUsd * 100)

        const invoice = await stripe.invoices.create({
            customer: customerId,
            collection_method: 'charge_automatically',
            auto_advance: true,
            description,
            metadata: { platformId, type: 'a2p-compliance-fee' },
        })
        assertNotNullOrUndefined(invoice.id, 'Invoice ID is undefined')

        await stripe.invoiceItems.create({
            customer: customerId,
            amount: amountInCents,
            currency: 'usd',
            invoice: invoice.id,
            description,
            metadata: { platformId, type: 'a2p-compliance-fee' },
        })

        const finalized = await stripe.invoices.finalizeInvoice(invoice.id)
        assertNotNullOrUndefined(finalized.id, 'Finalized invoice ID is undefined')

        await stripe.invoices.pay(finalized.id, {
            off_session: true,
            payment_method: paymentMethod,
        })

        log.info({ platformId, amountInUsd, description }, 'Charged A2P one-time fee')
    },

    async updateA2pCampaignSubscriptionQuantity(params: { subscriptionId: string, quantity: number }): Promise<void> {
        // Source the Stripe Price ID from chargeable_action first (super-admin
        // editable via the pricing page), fall back to the env var the platform
        // booted with. Returns null only if neither is set — no-op in that case.
        const priceId = await chargeableActionService(log).resolveStripePriceId(
            ChargeableActionSlug.A2P_CAMPAIGN_MONTHLY,
            FLOBYTE_A2P_CAMPAIGN_MONTHLY_PRICE_ID || undefined,
        )
        if (priceId === null) return

        const stripe = this.getStripe()
        if (isNil(stripe)) return

        const { subscriptionId, quantity } = params
        const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
            expand: ['items.data.price'],
        })

        const existing = subscription.items.data.find(i => i.price.id === priceId)
        const items: Stripe.SubscriptionUpdateParams.Item[] = []

        if (existing) {
            if (quantity > 0) {
                items.push({ id: existing.id, quantity })
            }
            else {
                items.push({ id: existing.id, deleted: true })
            }
        }
        else if (quantity > 0) {
            items.push({ price: priceId, quantity })
        }
        else {
            return
        }

        await stripe.subscriptions.update(subscriptionId, {
            items,
            proration_behavior: 'always_invoice',
        })

        log.info({ subscriptionId, quantity }, 'Updated A2P campaign subscription quantity')
    },
})

async function updateSubscription(params: { stripe: Stripe, subscription: Stripe.Subscription, extraActiveFlows: number }): Promise<void> {
    const { stripe, subscription, extraActiveFlows } = params
    const items: Stripe.SubscriptionUpdateParams.Item[] = []
    const current = subscription.items.data.find(i => i.price.id === FLOBYTE_ACTIVE_FLOWS_PRICE_ID)

    if (current?.id) {
        items.push({ id: current.id, deleted: true })
    }
    if (extraActiveFlows > 0) {
        items.push({ price: FLOBYTE_ACTIVE_FLOWS_PRICE_ID, quantity: extraActiveFlows })
    }

    await stripe.subscriptions.update(subscription.id, {
        items,
        proration_behavior: 'always_invoice',
    })
}

async function updateSubscriptionSchedule(params: {
    stripe: Stripe
    scheduleId: string
    subscription: Stripe.Subscription
    log: FastifyBaseLogger
    extraActiveFlows: number
    isFreeDowngrade: boolean
}): Promise<void> {
    const { stripe, scheduleId, subscription, log, extraActiveFlows, isFreeDowngrade } = params

    const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId)
    const activeItem = subscription.items.data.find(i => i.price.id === FLOBYTE_ACTIVE_FLOWS_PRICE_ID)
    const currentPeriodStart = activeItem?.current_period_start ?? apDayjs().startOf('month').unix()
    const currentPeriodEnd = activeItem?.current_period_end ?? apDayjs().endOf('month').unix()

    const currentPhaseItems: Stripe.SubscriptionScheduleUpdateParams.Phase.Item[] = subscription.items.data.map(item => ({
        price: item.price.id,
        quantity: item.quantity ?? undefined,
    }))

    const nextPhaseItems: Stripe.SubscriptionScheduleUpdateParams.Phase.Item[] = []
    if (extraActiveFlows > 0) {
        nextPhaseItems.push({ price: FLOBYTE_ACTIVE_FLOWS_PRICE_ID, quantity: extraActiveFlows })
    }

    const phases: Stripe.SubscriptionScheduleUpdateParams.Phase[] = [
        { items: currentPhaseItems, start_date: currentPeriodStart, end_date: currentPeriodEnd },
    ]

    if (!isFreeDowngrade) {
        phases.push({ items: nextPhaseItems, start_date: currentPeriodEnd })
    }

    await stripe.subscriptionSchedules.update(scheduleId, {
        phases,
        end_behavior: isFreeDowngrade ? 'cancel' : 'release',
    })

    log.info({
        scheduleId,
        subscriptionId: subscription.id,
        effectiveDate: new Date(currentPeriodEnd * 1000).toISOString(),
        willCancel: isFreeDowngrade,
    }, 'Updated Flobyte subscription schedule for plan change')
}

async function createSubscriptionSchedule(params: {
    stripe: Stripe
    subscription: Stripe.Subscription
    log: FastifyBaseLogger
    extraActiveFlows: number
    isFreeDowngrade: boolean
}): Promise<void> {
    const { stripe, subscription, log, extraActiveFlows, isFreeDowngrade } = params
    const schedule = await stripe.subscriptionSchedules.create({ from_subscription: subscription.id })
    await updateSubscriptionSchedule({ stripe, scheduleId: schedule.id, subscription, log, extraActiveFlows, isFreeDowngrade })
}

export enum FloByteStripeCheckoutType {
    AI_CREDIT_PAYMENT = 'ai-credit-payment',
    AI_CREDIT_AUTO_TOP_UP = 'ai-credit-auto-top-up',
    WEB_SEARCH_CREDIT_PAYMENT = 'web-search-credit-payment',
    SMS_CREDIT_PAYMENT = 'sms-credit-payment',
    VOICE_MINUTE_PAYMENT = 'voice-minute-payment',
    MEETING_MINUTE_PAYMENT = 'meeting-minute-payment',
}
