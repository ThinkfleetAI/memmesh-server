import { ActivepiecesError, ErrorCode, PlatformUsageMetric } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Subjects stock-limit gate (memory.subjects) — the headline billing ladder.
 *
 * Pins `memoryQuotaService.assertWithinLimit` for the SUBJECTS feature: it
 * throws QUOTA_EXCEEDED/MEMORY_SUBJECTS at the cap, passes below it, is a no-op
 * when unlimited, and — when Lago is unreachable — falls back to the Free-tier
 * default (1,000). The Lago entitlement checker + billing bridge are mocked so
 * this stays a pure unit test (no DB, no network).
 */

type FakeEntitlements = {
    privilege: (feature: string, privilege: string) => number | null | undefined
    has: (feature: string) => boolean
}

// Mutated per-test to drive the entitlement state the quota service reads.
let entitlements: FakeEntitlements | null = null

vi.mock('../../../../src/app/flobyte/billing/lago-entitlement-checker.service', () => ({
    lagoEntitlementChecker: () => ({
        getEntitlements: async () => entitlements,
    }),
}))
vi.mock('../../../../src/app/flobyte/billing/lago-billing-bridge.service', () => ({
    lagoBillingBridge: () => ({
        getMeterUsage: async () => null,
        reportUsage: async () => false,
    }),
}))

import { MemoryFeature } from '../../../../src/app/chatbot/agent-memory/billing/memory-entitlements'
import { memoryQuotaService } from '../../../../src/app/chatbot/agent-memory/billing/memory-quota.service'

// memoryQuotaService only threads `log` into the (mocked) billing factories.
const log = {} as never

function ents(limit: number | null | undefined): FakeEntitlements {
    return {
        privilege: (feature) => (feature === MemoryFeature.SUBJECTS ? limit : null),
        has: () => false,
    }
}

async function assertSubjects(current: number): Promise<void> {
    await memoryQuotaService(log).assertWithinLimit({
        platformId: 'p1',
        feature: MemoryFeature.SUBJECTS,
        metric: PlatformUsageMetric.MEMORY_SUBJECTS,
        current,
    })
}

async function expectQuotaExceeded(current: number): Promise<void> {
    try {
        await assertSubjects(current)
        throw new Error('expected QUOTA_EXCEEDED, but the assert passed')
    }
    catch (err) {
        expect(err).toBeInstanceOf(ActivepiecesError)
        const ap = err as ActivepiecesError
        expect(ap.error.code).toBe(ErrorCode.QUOTA_EXCEEDED)
        expect((ap.error.params as { metric: string }).metric).toBe(PlatformUsageMetric.MEMORY_SUBJECTS)
    }
}

describe('subjects stock-limit gate', () => {
    beforeEach(() => {
        entitlements = null
    })

    it('throws QUOTA_EXCEEDED when adding one more would exceed the cap', async () => {
        entitlements = ents(1_000)
        await expectQuotaExceeded(1_000) // 1000 + 1 > 1000
    })

    it('passes when there is room for one more subject', async () => {
        entitlements = ents(1_000)
        await expect(assertSubjects(999)).resolves.toBeUndefined() // 999 + 1 == 1000
    })

    it('is a no-op when the plan grants unlimited subjects (privilege absent)', async () => {
        entitlements = ents(undefined) // attached, no limit → unlimited
        await expect(assertSubjects(10_000_000)).resolves.toBeUndefined()
    })

    it('falls back to the Free-tier default (1,000) when Lago is unreachable', async () => {
        entitlements = null // Lago down / no entitlements
        await expect(assertSubjects(0)).resolves.toBeUndefined()
        await expectQuotaExceeded(1_000)
    })
})
