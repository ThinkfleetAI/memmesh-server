/**
 * Response shape for `GET /v1/memory/platform/usage` — the platform-admin
 * dashboard's billing snapshot. Plan + limits come from the engine-facing
 * platform_license_state cache; live meter/stock usage comes from Lago.
 *
 * FAIL-SOFT contract: when Lago is unreachable, plan + limits are still served
 * from license-state and `used` values are set to -1 (= "unknown") rather than
 * 500-ing the dashboard. `-1` on a LIMIT means unlimited; `-1` on a USED value
 * means "couldn't read live usage".
 */

export type MemoryUsageMeter = {
    /** Period-to-date usage. -1 = unknown (Lago unreachable). */
    used: number
    /** Plan allowance. -1 = unlimited. */
    limit: number
}

export type MemoryPlatformUsageResponse = {
    platformId: string
    plan: {
        /** Lago plan code, e.g. `memory-growth`. */
        code: string
        /** Free-form plan tier as stored in license-state. */
        tier: string
        /** Human-readable plan name. */
        name: string
    }
    meters: {
        eventsIngested: MemoryUsageMeter
        predictions: MemoryUsageMeter
    }
    stock: {
        subjects: MemoryUsageMeter
        activeTriggers: MemoryUsageMeter
    }
    features: {
        /** Every memory feature code the product defines. */
        available: string[]
        /** The subset enabled on this platform's plan. */
        enabled: string[]
    }
    /** Hosted Lago portal URL, or null when Lago is disabled/unprovisioned. */
    portalUrl: string | null
    /** ISO timestamp this snapshot was assembled. */
    fetchedAt: string
}
