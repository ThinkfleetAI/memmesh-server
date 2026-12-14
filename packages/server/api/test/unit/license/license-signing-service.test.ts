import { describe, it, expect } from 'vitest'
import {
    defaultLifetimeSecs,
    licenseSigningService,
} from '../../../src/app/license/license-signing-service'

/**
 * These pin a policy, not an implementation detail.
 *
 * `exp` and `refresh_at` answer different questions — how long an engine
 * survives without reaching us, versus how often a reachable one checks in —
 * and the failure modes of getting either wrong are silent. A self-host token
 * that expires mid-contract drops a paying customer to free tier with no
 * warning they can act on; a connected token that never checks in cannot be
 * revoked. Both are cheap to reintroduce by "simplifying" the clamp.
 */

const DAY = 24 * 60 * 60

function issueAndDecode(input: Parameters<typeof licenseSigningService.issue>[0]) {
    return licenseSigningService
        .issue(input)
        .then((t) => licenseSigningService.decodeUnsafe(t)!)
}

const base = {
    customerId: 'cus_test',
    planTier: 'pro' as const,
    memoryCap: 10_000,
    features: [],
}

describe('license token lifetime policy', () => {
    it('gives connected installs one day, not one hour', () => {
        // The 1h default meant refreshing every 30 minutes: 48 calls per
        // install per day, for a revocation window nobody was using.
        expect(defaultLifetimeSecs('desktop')).toBe(DAY)
        expect(defaultLifetimeSecs('thinkfleet_saas')).toBe(DAY)
    })

    it('gives self-host a contract-length token, because it may be air-gapped', () => {
        // On the connected default an air-gapped deployment silently drops to
        // free tier about eight days in — an expiry it cannot see coming and
        // cannot fix without network access.
        expect(defaultLifetimeSecs('self_host_saas')).toBe(365 * DAY)
    })

    it('refreshes a connected token at its half-life', async () => {
        const c = await issueAndDecode({ ...base, environment: 'desktop' })
        expect(c.exp - c.iat).toBe(DAY)
        expect(c.refresh_at - c.iat).toBe(DAY / 2)
    })

    it('still checks in daily on a year-long token', async () => {
        // Without the ceiling, half-life would put refresh_at six months out,
        // so a revocation could not reach a perfectly reachable engine for
        // half a year. An air-gapped one simply fails the check and keeps
        // running on its long `exp` — which is the whole point of the split.
        const c = await issueAndDecode({ ...base, environment: 'self_host_saas' })
        expect(c.exp - c.iat).toBe(365 * DAY)
        expect(c.refresh_at - c.iat).toBe(DAY)
    })

    it('never lets a short token spin the refresh loop', async () => {
        const c = await issueAndDecode({
            ...base,
            environment: 'desktop',
            lifetimeSecs: 60,
        })
        // Half-life would be 30 seconds; the floor holds it at 30 minutes.
        expect(c.refresh_at - c.iat).toBe(30 * 60)
    })

    it('lets an explicit lifetime override the policy', async () => {
        // How a Team or Enterprise customer buys a faster revocation answer
        // for their security review.
        const c = await issueAndDecode({
            ...base,
            environment: 'desktop',
            lifetimeSecs: 4 * 60 * 60,
        })
        expect(c.exp - c.iat).toBe(4 * 60 * 60)
        expect(c.refresh_at - c.iat).toBe(2 * 60 * 60)
    })
})
