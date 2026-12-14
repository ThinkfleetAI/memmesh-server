import {encodePathSegment, LagoHttp } from './lago-http'
import { CreateSubscriptionRequest, LagoSubscription } from './types'

export const subscriptionsService = (http: LagoHttp) => ({
    async create(req: CreateSubscriptionRequest): Promise<LagoSubscription> {
        const res = await http.post<{ subscription: LagoSubscription }>(
            '/subscriptions', { subscription: req },
        )
        return res.subscription
    },

    async findByExternalId(externalId: string): Promise<LagoSubscription | null> {
        const res = await http.getOrNull<{ subscription: LagoSubscription }>(
            `/subscriptions/${encodePathSegment(externalId)}`,
        )
        return res?.subscription ?? null
    },

    async listByCustomer(externalCustomerId: string): Promise<LagoSubscription[]> {
        const res = await http.get<{ subscriptions: LagoSubscription[] }>(
            `/subscriptions?external_customer_id=${encodePathSegment(externalCustomerId)}`,
        )
        return res.subscriptions
    },

    /** Terminate immediately. Use plan upgrade flow for plan changes (upgradePlan). */
    async terminate(externalId: string): Promise<LagoSubscription> {
        const res = await http.delete<{ subscription: LagoSubscription }>(
            `/subscriptions/${encodePathSegment(externalId)}`,
        )
        return res.subscription
    },

    /**
     * Switch a customer's existing subscription to a new plan.
     * Creating a subscription with the same external_id on the same customer
     * performs an in-place plan change in Lago.
     */
    async upgradePlan(externalId: string, externalCustomerId: string,
        newPlanCode: string): Promise<LagoSubscription> {
        return this.create({
            external_customer_id: externalCustomerId,
            external_id: externalId,
            plan_code: newPlanCode,
        })
    },
})

export type SubscriptionsService = ReturnType<typeof subscriptionsService>
