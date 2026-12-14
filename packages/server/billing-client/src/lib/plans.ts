import {encodePathSegment, LagoHttp } from './lago-http'
import { LagoPlan } from './types'

export const plansService = (http: LagoHttp) => ({
    async findByCode(code: string): Promise<LagoPlan | null> {
        const res = await http.getOrNull<{ plan: LagoPlan }>(
            `/plans/${encodePathSegment(code)}`,
        )
        return res?.plan ?? null
    },

    async list(): Promise<LagoPlan[]> {
        const res = await http.get<{ plans: LagoPlan[] }>('/plans?per_page=100')
        return res.plans
    },

    /**
     * Replace a plan's metadata. Used by the in-app Plan Management UI to
     * sync visibility tags (bundle, hidden_in_portal, visible_to_products)
     * to Lago so the customer portal filters correctly.
     *
     * Lago accepts metadata as a flat string-value hash. Pass `{}` to clear.
     */
    async updateMetadata(code: string, metadata: Record<string, string>): Promise<LagoPlan> {
        const res = await http.put<{ plan: LagoPlan }>(
            `/plans/${encodePathSegment(code)}`,
            { plan: { metadata } },
        )
        return res.plan
    },
})

export type PlansService = ReturnType<typeof plansService>
