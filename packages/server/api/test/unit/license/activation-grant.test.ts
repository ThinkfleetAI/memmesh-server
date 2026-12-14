import { describe, expect, it } from 'vitest'

import { activationGrantFor, asTier } from '../../../src/app/license/activation-grant'

/**
 * The rule that decides what a minted activation code is worth.
 *
 * The bug these pin: `/codes` asserted the caller held the on-device
 * entitlement and then minted `free` / 500 / no features regardless. An
 * enterprise customer passed the check and got a free-tier code, so their
 * engine activated successfully and then reported `free` — gating the features
 * they were paying for. Every test here is written against that failure.
 */

const ENTERPRISE = {
    planTier: 'enterprise',
    // The column is a string; the reconciler writes it via String(number).
    memoryCap: '9007199254740991',
    features: ['memory.on_device', 'memory.health_vertical'],
}

describe('activationGrantFor — a paid platform mints a paid code', () => {
    it('gives an enterprise platform its own tier, not free', () => {
        const grant = activationGrantFor({
            state: ENTERPRISE,
            isSuper: false,
            requested: {},
        })
        expect(grant.planTier).toBe('enterprise')
        expect(grant.memoryCap).toBe(9007199254740991)
        expect(grant.features).toEqual(['memory.on_device', 'memory.health_vertical'])
    })

    it('does not let a normal user choose their own environment', () => {
        // This route mints codes for engine installs. Honouring a requested
        // environment would let a desktop plan claim a self-host licence.
        const grant = activationGrantFor({
            state: ENTERPRISE,
            isSuper: false,
            requested: { environment: 'self_host_saas', planTier: 'enterprise' },
        })
        expect(grant.environment).toBe('desktop')
    })

    it('ignores a normal user asking for more than they hold', () => {
        const grant = activationGrantFor({
            state: { planTier: 'free', memoryCap: '500', features: [] },
            isSuper: false,
            requested: {
                planTier: 'enterprise',
                memoryCap: 1_000_000,
                features: ['memory.on_device'],
            },
        })
        expect(grant.planTier).toBe('free')
        expect(grant.memoryCap).toBe(500)
        expect(grant.features).toEqual([])
    })
})

describe('activationGrantFor — fail-safe when we cannot show they are paid', () => {
    it('falls back to free defaults with no billing state', () => {
        const grant = activationGrantFor({ state: null, isSuper: false, requested: {} })
        expect(grant).toEqual({
            planTier: 'free',
            environment: 'desktop',
            memoryCap: 500,
            features: [],
        })
    })

    it('falls back to the free cap rather than NaN on an unparseable cap', () => {
        // A NaN cap would propagate into the JWT and compare false against
        // every limit, which reads as "unlimited" — the opposite of safe.
        const grant = activationGrantFor({
            state: { planTier: 'pro', memoryCap: 'not-a-number', features: [] },
            isSuper: false,
            requested: {},
        })
        expect(grant.memoryCap).toBe(500)
        expect(Number.isNaN(grant.memoryCap)).toBe(false)
    })

    it('treats missing features as none, never as undefined', () => {
        const grant = activationGrantFor({
            state: { planTier: 'pro', memoryCap: '5000' },
            isSuper: false,
            requested: {},
        })
        expect(grant.features).toEqual([])
    })
})

describe('activationGrantFor — the super-admin override', () => {
    it('honours an explicit override, for a deploy with no billing row', () => {
        const grant = activationGrantFor({
            state: null,
            isSuper: true,
            requested: {
                planTier: 'enterprise',
                environment: 'self_host_saas',
                memoryCap: 1_000_000,
                features: ['memory.on_device'],
            },
        })
        expect(grant).toEqual({
            planTier: 'enterprise',
            environment: 'self_host_saas',
            memoryCap: 1_000_000,
            features: ['memory.on_device'],
        })
    })

    it('a PARTIAL override does not silently downgrade a paying platform', () => {
        // The regression that would reintroduce the bug: fields the admin did
        // not name must fall back to the entitlement, not to `free`.
        const grant = activationGrantFor({
            state: ENTERPRISE,
            isSuper: true,
            requested: { environment: 'self_host_saas' },
        })
        expect(grant.planTier).toBe('enterprise')
        expect(grant.memoryCap).toBe(9007199254740991)
        expect(grant.features).toEqual(ENTERPRISE.features)
        expect(grant.environment).toBe('self_host_saas')
    })
})

describe('asTier — two vocabularies meet here', () => {
    it('accepts a LAGO PLAN CODE, which is what platform_license_state holds', () => {
        // The live failure: Lago said Enterprise, billing-sync stored
        // `memory-enterprise` verbatim, and narrowing to a LicenseTier mapped
        // it to free. The customer was downgraded by a translation gap.
        expect(asTier('memory-enterprise')).toBe('enterprise')
        expect(asTier('memory-pro')).toBe('pro')
        expect(asTier('memory-free')).toBe('free')
    })

    it('still accepts a bare tier, which is what an admin override sends', () => {
        expect(asTier('enterprise')).toBe('enterprise')
        expect(asTier('team')).toBe('team')
    })

    it('returns undefined for a code in NEITHER vocabulary', () => {
        // Not `free`. Answering free here is exactly how a paying account gets
        // downgraded; the caller has to decide, and say so.
        expect(asTier('memory-something-new')).toBeUndefined()
        expect(asTier('nonsense')).toBeUndefined()
        expect(asTier(null)).toBeUndefined()
    })
})

describe('activationGrantFor — a Lago plan code grants the real tier', () => {
    it('grants enterprise for the plan code Lago actually stores', () => {
        const grant = activationGrantFor({
            state: { planTier: 'memory-enterprise', memoryCap: '9007199254740991', features: ['memory.on_device'] },
            isSuper: false,
            requested: {},
        })
        expect(grant.planTier).toBe('enterprise')
        expect(grant.features).toEqual(['memory.on_device'])
    })

    it('falls back to free for an unmapped code, but only that one', () => {
        const grant = activationGrantFor({
            state: { planTier: 'memory-not-a-plan', memoryCap: '500', features: [] },
            isSuper: false,
            requested: {},
        })
        expect(grant.planTier).toBe('free')
    })
})
