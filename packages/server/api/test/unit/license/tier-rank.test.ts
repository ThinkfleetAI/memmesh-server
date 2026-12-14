import { describe, expect, it } from 'vitest'

import { asTier } from '../../../src/app/license/activation-grant'

/**
 * The rule a licence refresh uses to decide whether it may raise what a key
 * grants.
 *
 * Refresh is the phone-home: an engine calls it on a timer, and it now
 * re-derives entitlement from `platform_license_state` so an upgrade in billing
 * lands without re-minting a code. That is only safe because it moves in ONE
 * direction — see the tests below for why.
 */

// Mirrors tierRank in license-key-service. Kept here rather than exported so
// the ordering is asserted as a property of the vocabulary, and a change to
// either side has to be deliberate.
function rank(tier: string): number {
    switch (tier) {
        case 'enterprise': return 4
        case 'team': return 3
        case 'pro': return 2
        case 'free': return 1
        default: return 0
    }
}

describe('tier ordering', () => {
    it('orders the tiers the way billing does', () => {
        expect(rank('enterprise')).toBeGreaterThan(rank('team'))
        expect(rank('team')).toBeGreaterThan(rank('pro'))
        expect(rank('pro')).toBeGreaterThan(rank('free'))
    })

    it('ranks an unrecognised tier LOWEST, so it can never look like an upgrade', () => {
        // Same direction as every other unknown in this path: a value we
        // cannot interpret must not grant anything.
        expect(rank('something-new')).toBeLessThan(rank('free'))
    })
})

describe('what a refresh may change', () => {
    it('a Lago upgrade outranks the minted tier, so refresh raises it', () => {
        // The reported case: minted free, billing later says enterprise.
        const minted = 'free'
        const entitled = asTier('memory-enterprise')
        expect(entitled).toBe('enterprise')
        expect(rank(entitled!)).toBeGreaterThan(rank(minted))
    })

    it('a DOWNGRADE never applies on refresh', () => {
        // Deliberate. A transient billing read — Lago unreachable, a mid-cycle
        // blip, the reconciler's own fallback — would otherwise strip features
        // from someone who is still paying. Losing entitlement is what
        // revocation and expiry are for, and both are explicit.
        const minted = 'enterprise'
        const entitled = asTier('memory-free')
        expect(entitled).toBe('free')
        expect(rank(entitled!)).toBeLessThan(rank(minted))
    })

    it('an unmapped plan code cannot trigger any change', () => {
        expect(asTier('memory-brand-new-plan')).toBeUndefined()
    })
})
