import { ActivepiecesError, ErrorCode } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Structural stand-in for `EntitlementSet`. Spelled out here rather than
 * imported from `@activepieces/billing-client` because that package has no
 * alias in vitest.config.ts and pulling it in for three method signatures would
 * be the test dragging in the billing HTTP client.
 */
type FakeEntitlementSet = {
    has(code: string): boolean
    privilege(code: string, privilege: string): number | undefined | null
    raw: unknown[]
}

const getEntitlements = vi.fn<(platformId: string) => Promise<FakeEntitlementSet | null>>()

vi.mock('../../../src/app/flobyte/billing/lago-entitlement-checker.service', () => ({
    lagoEntitlementChecker: () => ({ getEntitlements }),
}))

import {
    MEMORY_DEFAULT_BOOLEAN_FEATURES,
    MemoryFeature,
} from '../../../src/app/chatbot/agent-memory/billing/memory-entitlements'
import {
    assertSyncEntitled,
    SYNC_MIN_PLAN_CODE,
    SYNC_MIN_PLAN_NAME,
} from '../../../src/app/chatbot/agent-memory/memory-sync-entitlement'
import {
    SyncOutcomeBucket,
    SyncRejectionCode,
    SyncRetryableCode,
    SyncSkipCode,
} from '../../../src/app/chatbot/agent-memory/memory-sync-outcome'

/**
 * Sync is the only paid capability the SaaS can actually enforce — it is the
 * one where we are the other end of the wire rather than shipping compute to
 * someone else's laptop. These tests are about the REFUSAL, not the check: a
 * check that refuses the wrong way is worse than no check, because it turns a
 * lapsed subscription into data loss.
 */

const log = {
    info() {}, error() {}, warn() {}, debug() {}, trace() {}, fatal() {}, silent() {},
    child() { return log },
} as unknown as FastifyBaseLogger

const PLATFORM = 'plat_test_00000000001'

/** An EntitlementSet attaching exactly the given feature codes. */
function entitlements(codes: string[]): FakeEntitlementSet {
    const set = new Set(codes)
    return {
        has: (code: string) => set.has(code),
        privilege: (code: string) => (set.has(code) ? undefined : null),
        raw: [],
    }
}

beforeEach(() => {
    getEntitlements.mockReset()
})

describe('assertSyncEntitled', () => {
    it('lets a plan that attaches memory.sync through', async () => {
        getEntitlements.mockResolvedValue(entitlements([MemoryFeature.SYNC]))
        await expect(assertSyncEntitled(log, PLATFORM)).resolves.toBeUndefined()
    })

    it('refuses a plan that does not attach it', async () => {
        // A live Lago answering for a customer with no sync feature — which is
        // also what an unknown customer looks like, because Lago answers a
        // filtered subscription list with `200 []` and that builds an EMPTY
        // set, not a null one. The free tier is genuinely refused.
        getEntitlements.mockResolvedValue(entitlements([]))
        await expect(assertSyncEntitled(log, PLATFORM)).rejects.toThrow(ActivepiecesError)
    })

    it('refuses with FEATURE_DISABLED, which the error handler maps to 402', async () => {
        // 402 is what makes the refusal distinguishable on the wire. 200-with-
        // rejections means "this item is malformed"; 5xx means "try again
        // later"; 403 is what the authz layer and an unbindable project already
        // mean to the engine. Payment Required means exactly one thing.
        getEntitlements.mockResolvedValue(entitlements([]))
        const err = await assertSyncEntitled(log, PLATFORM).catch((e: unknown) => e)
        expect(err).toBeInstanceOf(ActivepiecesError)
        expect((err as ActivepiecesError).error.code).toBe(ErrorCode.FEATURE_DISABLED)
    })

    it('names the plan rather than the feature code alone', async () => {
        getEntitlements.mockResolvedValue(entitlements([]))
        const err = await assertSyncEntitled(log, PLATFORM).catch((e: unknown) => e)
        const message = ((err as ActivepiecesError).error.params as { message: string }).message
        expect(message).toContain(SYNC_MIN_PLAN_NAME)
        expect(message).toContain(SYNC_MIN_PLAN_CODE)
        expect(message).toContain('billing.thinkfleet.ai')
    })

    it('tells the user their queued memories are safe', async () => {
        // Not decoration. The refusal is non-destructive precisely because it
        // carries no per-item verdict, and the person reading it has no way to
        // know that unless we say so. If this assertion ever fails because
        // someone reached for the generic assertEntitled message, the semantics
        // have probably drifted too.
        getEntitlements.mockResolvedValue(entitlements([]))
        const err = await assertSyncEntitled(log, PLATFORM).catch((e: unknown) => e)
        const message = ((err as ActivepiecesError).error.params as { message: string }).message
        expect(message).toMatch(/pending/i)
        expect(message).toMatch(/nothing was (written|rejected)/i)
    })

    it('carries no per-item outcome arrays', async () => {
        // The property the four-bucket taxonomy depends on: a refused push
        // returns no ids at all, so the engine has nothing it could mark
        // `conflict`. An error that smuggled a `rejected` array back would
        // reintroduce the silent-loss bug through the side door.
        getEntitlements.mockResolvedValue(entitlements([]))
        const err = await assertSyncEntitled(log, PLATFORM).catch((e: unknown) => e)
        const params = (err as ActivepiecesError).error.params as Record<string, unknown>
        for (const bucket of Object.values(SyncOutcomeBucket)) {
            expect(params[bucket]).toBeUndefined()
        }
    })

    it('allows when nothing is answering the billing question', async () => {
        // `null` means Lago is disabled (on-prem, CE, dev) or unreachable —
        // never "this customer has no subscription". An outage is not evidence
        // that someone stopped paying, and a self-hosted install has no plans
        // to be off in the first place.
        getEntitlements.mockResolvedValue(null)
        await expect(assertSyncEntitled(log, PLATFORM)).resolves.toBeUndefined()
        expect(MEMORY_DEFAULT_BOOLEAN_FEATURES.has(MemoryFeature.SYNC)).toBe(true)
    })

    it('does not swallow unrelated failures', async () => {
        // Only FEATURE_DISABLED is rewritten. A Lago client blowing up must
        // still surface as itself — a 500 the engine treats as "try again",
        // not a 402 that tells a paying customer to buy a plan they have.
        getEntitlements.mockRejectedValue(new Error('lago client exploded'))
        await expect(assertSyncEntitled(log, PLATFORM)).rejects.toThrow('lago client exploded')
    })
})

describe('the refusal stays out of the per-item taxonomy', () => {
    it('has no entitlement member in any per-item bucket', () => {
        // Filing "not entitled" under `retryable` looks harmless and is not:
        // the engine flips a retryable row to `conflict` after
        // RETRY_MAX_ATTEMPTS (12) consecutive failures, roughly a day. A lapsed
        // subscription outlives that trivially, so the queue would be dropped
        // on day two — the exact silent-loss bug the four buckets were
        // introduced to fix. A fifth ARRAY fails the same way via the
        // "mentioned in no bucket → retryable" rule on an older engine.
        const codes = [
            ...Object.values(SyncOutcomeBucket),
            ...Object.values(SyncRejectionCode),
            ...Object.values(SyncRetryableCode),
            ...Object.values(SyncSkipCode),
        ].map((c) => c.toLowerCase())
        for (const code of codes) {
            expect(code).not.toMatch(/entitle|plan|subscription|billing|payment/)
        }
    })
})
