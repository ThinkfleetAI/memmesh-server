import {encodePathSegment, LagoHttp } from './lago-http'
import { Entitlement } from './types'

/**
 * Per-subscription entitlement view. Read at request-time to gate features.
 *
 * Memoize the EntitlementSet (via `entitlements.forSubscription`) at the
 * request level — repeated `.has()` / `.limit()` calls then run in-memory.
 */
export type EntitlementSet = {
    /** True when the customer's plan attaches this feature code. */
    has(featureCode: string): boolean
    /**
     * Numeric privilege value (e.g. `limit`, `included_monthly`).
     * Returns `undefined` if the feature is attached but no privilege exists
     * (which means "unlimited" in our convention), or `null` if the feature
     * isn't attached at all.
     */
    privilege(featureCode: string, privilegeCode: string):
        number | undefined | null
    /** Raw entitlement objects (for serialization). */
    raw: Entitlement[]
}

export const entitlementsService = (http: LagoHttp) => ({
    async listForPlan(planCode: string): Promise<Entitlement[]> {
        const res = await http.get<{ entitlements: Entitlement[] }>(
            `/plans/${encodePathSegment(planCode)}/entitlements`,
        )
        return res.entitlements
    },

    async listForSubscription(
        externalSubscriptionId: string,
    ): Promise<Entitlement[]> {
        const res = await http.get<{ entitlements: Entitlement[] }>(
            `/subscriptions/${encodePathSegment(externalSubscriptionId)}/entitlements`,
        )
        return res.entitlements
    },

    async forSubscription(externalSubscriptionId: string): Promise<EntitlementSet> {
        const ents = await this.listForSubscription(externalSubscriptionId)
        return buildEntitlementSet(ents)
    },

    /** Build from already-fetched entitlements (no extra HTTP call). */
    buildSet(entitlements: Entitlement[]): EntitlementSet {
        return buildEntitlementSet(entitlements)
    },
})

function buildEntitlementSet(ents: Entitlement[]): EntitlementSet {
    const byCode = new Map(ents.map((e) => [e.code, e]))
    return {
        has(code) {
            return byCode.has(code)
        },
        privilege(code, privCode) {
            const ent = byCode.get(code)
            if (!ent) return null
            const priv = ent.privileges.find((p) => p.code === privCode)
            if (!priv || priv.value === undefined) return undefined
            const v = priv.value
            if (typeof v === 'number') return v
            if (typeof v === 'string') {
                const n = Number(v)
                return Number.isFinite(n) ? n : undefined
            }
            return undefined
        },
        raw: ents,
    }
}

export type EntitlementsService = ReturnType<typeof entitlementsService>
