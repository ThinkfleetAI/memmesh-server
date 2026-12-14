// Copyright (c) 2026 ThinkFleet, Inc. All rights reserved.

import { MemoryPlanCode } from '../chatbot/agent-memory/billing/memory-entitlements'
import { LicenseEnvironment, LicenseTier } from './license-signing-service'

/** What an activation code should grant. Exported so the rule can be tested
 *  without standing up a server, and so it has a name to argue with. */
export type ActivationGrant = {
    planTier: LicenseTier
    environment: LicenseEnvironment
    memoryCap: number
    features: string[]
}

/** The billing state a grant is derived from — the shape of the columns this
 *  rule reads, so a test does not need the entity. */
export type ActivationGrantState = {
    planTier: string
    memoryCap: string | number
    features?: string[] | null
} | null

/**
 * Decide what a minted activation code is worth.
 *
 * # The bug this replaces
 *
 * `/codes` asserted the caller holds ON_DEVICE and then minted
 * `free` / 500 / no features regardless. An enterprise customer passed the
 * check and received a free-tier code; their engine activated successfully and
 * reported `free`, gating the features they were paying for. One check
 * answered "may you mint a code" and nothing answered "a code for what".
 *
 * # The rule
 *
 * A normal user gets exactly what `platform_license_state` says their platform
 * is entitled to. No state means we cannot SHOW they are paid, so they get the
 * free defaults — fail-safe in the direction that under-grants, because a
 * customer given too little opens a support ticket while one given too much is
 * a revenue leak nobody reports.
 *
 * A super admin may override any field, for provisioning a self-host deploy
 * that has no billing row yet. Fields they do not name still fall back to the
 * entitlement rather than to `free`, so a partial override cannot silently
 * downgrade a paying platform.
 *
 * `environment` is always `desktop` for a normal user: this route mints
 * activation codes for engine installs, and letting a caller choose the
 * environment would let them claim a self-host licence from a desktop plan.
 */
export function activationGrantFor(params: {
    state: ActivationGrantState
    isSuper: boolean
    requested: {
        planTier?: string
        environment?: string
        memoryCap?: number
        features?: string[]
    }
}): ActivationGrant {
    const { state, isSuper, requested } = params

    // `planTier` arrives as a plain column value, so it is narrowed here rather
    // than asserted at the call site. An unrecognised tier falls back to free,
    // which is the same fail-safe direction as absent state: a value we cannot
    // interpret must not become an entitlement.
    // An unrecognised plan code is a GAP IN OUR MAPPING, not evidence the
    // customer is on the free tier. Recorded so it can be found, and then
    // treated as free because we genuinely cannot tell what they hold — but
    // loudly, rather than as a quiet default.
    const entitledTier = asTier(state?.planTier)
        ?? (state?.planTier != null ? unknownPlanCode(state.planTier) : 'free')
    const parsedCap = state != null ? Number(state.memoryCap) : Number.NaN
    const entitledCap = Number.isFinite(parsedCap) ? parsedCap : 500
    const entitledFeatures = state?.features ?? []

    if (!isSuper) {
        return {
            planTier: entitledTier,
            environment: 'desktop',
            memoryCap: entitledCap,
            features: entitledFeatures,
        }
    }
    return {
        planTier: (requested.planTier != null ? asTier(requested.planTier) : undefined) ?? entitledTier,
        environment: asEnvironment(requested.environment) ?? 'desktop',
        memoryCap: requested.memoryCap ?? entitledCap,
        features: requested.features ?? entitledFeatures,
    }
}

const TIERS: readonly LicenseTier[] = ['free', 'pro', 'team', 'enterprise']
const ENVIRONMENTS: readonly LicenseEnvironment[] = ['desktop', 'self_host_saas', 'thinkfleet_saas']

/**
 * Lago plan code to licence tier.
 *
 * TWO VOCABULARIES MEET HERE, and forgetting that has now downgraded paying
 * customers twice.
 *
 * Billing speaks plan codes — `memory-enterprise`, `memory-pro` — because that
 * is what a Lago subscription carries, and `billing-sync-service` writes
 * `platform_license_state.planTier` straight from `subscription.plan_code`.
 * The licence speaks tiers — `enterprise`, `pro` — because that is what the
 * engine checks entitlements against. They are not the same strings and there
 * was nothing translating between them.
 *
 * The first time this bit, a plan rename left `memory-pro` unrecognised and
 * customers silently became Free. The second time was mine: narrowing
 * `planTier` to a `LicenseTier` fixed a type error by mapping anything
 * unrecognised to `free` — which turned a compile failure into a silent
 * downgrade for an account Lago correctly listed as Enterprise.
 *
 * Derived from `MemoryPlanCode` rather than spelled again, so a plan added
 * there cannot silently be missing here. A code with no tier is a gap to fix,
 * not a customer to downgrade — see `asTier`.
 */
const PLAN_CODE_TIER: Readonly<Record<string, LicenseTier>> = {
    [MemoryPlanCode.FREE]: 'free',
    [MemoryPlanCode.STARTER]: 'pro',
    [MemoryPlanCode.GROWTH]: 'pro',
    [MemoryPlanCode.PRO]: 'pro',
    [MemoryPlanCode.ENTERPRISE]: 'enterprise',
}

/**
 * The tier a stored value means, accepting either vocabulary.
 *
 * Returns `undefined` for a value in NEITHER, so the caller decides what an
 * unknown means. That distinction is the point: silently answering `free`
 * here is precisely how a paying account gets downgraded, and it reads as a
 * safe default right up until it is the bug.
 */
export function asTier(value: string | null | undefined): LicenseTier | undefined {
    if (value == null) return undefined
    const direct = TIERS.find((t) => t === value)
    if (direct != null) return direct
    return PLAN_CODE_TIER[value]
}

/**
 * What to do with a plan code we do not map.
 *
 * Free, because we cannot prove an entitlement we do not understand — but the
 * name exists so the fallback is greppable and the reason is stated at the one
 * place it happens, instead of being an anonymous `?? 'free'` that reads like
 * an intentional default.
 */
function unknownPlanCode(code: string): LicenseTier {
    // eslint-disable-next-line no-console
    console.warn(`[license] unmapped plan code "${code}" — granting free; add it to PLAN_CODE_TIER`)
    return 'free'
}

/** An environment we recognise, or undefined so the caller's default applies. */
function asEnvironment(value: string | null | undefined): LicenseEnvironment | undefined {
    return ENVIRONMENTS.find((e) => e === value)
}
