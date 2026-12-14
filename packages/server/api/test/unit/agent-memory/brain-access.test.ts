import { describe, expect, it, vi } from 'vitest'

import { brainAccessGuard, requestedBrainId } from '../../../src/app/chatbot/agent-memory/brain-access'

/**
 * These cover the BOUNDARY, which is a different property from the one
 * `integration/ce/agent-memory/brain-isolation.test.ts` already proves.
 *
 * That test shows a brain-scoped read returns only that brain's rows — the
 * FILTER works. It says nothing about whether a caller was entitled to name the
 * brain in the first place, which is the question REST left unasked: `brainId`
 * arrived from the caller and went straight into the filter.
 *
 * A correct filter over an unauthorized id is still a cross-boundary read.
 */

const req = (over: Record<string, unknown>) => ({
    query: undefined,
    body: undefined,
    params: undefined,
    principal: undefined,
    log: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() },
    ...over,
}) as never

describe('requestedBrainId — every way a brain id reaches a handler', () => {
    it('reads it from the query string', () => {
        expect(requestedBrainId(req({ query: { brainId: 'br_a' } }))).toBe('br_a')
    })

    it('reads it from the body', () => {
        expect(requestedBrainId(req({ body: { brainId: 'br_b' } }))).toBe('br_b')
    })

    it('prefers the query when both are present', () => {
        // Not arbitrary: checking one and missing the other is how a guard gets
        // bypassed, so the precedence is pinned rather than incidental.
        expect(requestedBrainId(req({ query: { brainId: 'br_q' }, body: { brainId: 'br_b' } }))).toBe('br_q')
    })

    it('ignores an empty or non-string id', () => {
        expect(requestedBrainId(req({ query: { brainId: '' } }))).toBeUndefined()
        expect(requestedBrainId(req({ body: { brainId: 42 } }))).toBeUndefined()
    })

    it('returns undefined when no brain is named', () => {
        expect(requestedBrainId(req({ query: { limit: 10 } }))).toBeUndefined()
    })
})

describe('brainAccessGuard', () => {
    it('lets a request naming no brain straight through', async () => {
        // Project scoping still applies; this control is only about the extra
        // dimension `brainId` opens. Blocking here would break every existing
        // caller.
        await expect(brainAccessGuard('test')(req({ query: {} }))).resolves.toBeUndefined()
    })

    it('fails CLOSED when a brain is named without a tenant context', async () => {
        // The case the guard exists for. An unauthenticated caller naming a
        // brain must be refused, not waved through for want of something to
        // check against.
        await expect(
            brainAccessGuard('test')(req({ query: { brainId: 'br_a' }, params: {}, principal: undefined })),
        ).rejects.toThrow()
    })

    it('fails closed when the project is present but the platform is not', async () => {
        await expect(
            brainAccessGuard('test')(req({
                query: { brainId: 'br_a' },
                params: { projectId: 'p1' },
                principal: { id: 'u1' },
            })),
        ).rejects.toThrow()
    })
})
