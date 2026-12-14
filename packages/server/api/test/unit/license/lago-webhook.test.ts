import crypto from 'crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
    verifySignature,
    webhookAction,
} from '../../../src/app/license/lago-webhook-controller'

/**
 * The webhook is what makes a subscription change take effect without a
 * human clicking a button. Before it, `platform_license_state` — the cap
 * table the engine reads on every write — moved only when a super-admin
 * pressed "Sync from billing", so an upgrade a customer had already paid
 * for might never land.
 *
 * These cover the two halves that can fail silently: which events cause a
 * re-sync, and whether an unsigned request can cause one at all.
 */

describe('which events refresh the engine-facing cap table', () => {
    it('every subscription lifecycle event re-syncs', () => {
        for (const type of [
            'subscription.started',
            'subscription.updated',
            'subscription.created',
            'subscription.terminated',
        ]) {
            expect(webhookAction(type, 'memory-pro').sync, type).toBe(true)
        }
    })

    /**
     * An upgrade is the case the manual-only trigger got wrong. Lago
     * expresses a plan change as lifecycle events on the subscription;
     * whichever arrives, the cap table must be re-derived from Lago
     * rather than left on the old plan.
     */
    it('an upgrade re-syncs and does not touch on-device keys', () => {
        const action = webhookAction('subscription.updated', 'memory-growth')
        expect(action.sync).toBe(true)
        expect(action.license).toBeNull()
    })

    it('a start issues an on-device key as well as syncing', () => {
        expect(webhookAction('subscription.started', 'memory-enterprise'))
            .toMatchObject({ sync: true, license: 'issue' })
    })

    it('a termination revokes as well as syncing', () => {
        expect(webhookAction('subscription.terminated', 'memory-pro'))
            .toMatchObject({ sync: true, license: 'revoke' })
    })

    /**
     * invoice.created is the yearly-renewal signal. The plan has not
     * changed, so re-deriving caps would be a Lago round-trip per invoice
     * for no new information.
     */
    it('an invoice renews the key but does not re-sync caps', () => {
        expect(webhookAction('invoice.created', undefined))
            .toMatchObject({ sync: false, license: 'renew' })
    })

    it('unrelated events do nothing', () => {
        for (const type of ['customer.created', 'wallet.updated', '']) {
            expect(webhookAction(type, undefined)).toMatchObject({ sync: false, license: null })
        }
    })
})

describe('an off-vocabulary plan code is reported, not dropped', () => {
    /**
     * This used to be a filter: a subscription whose plan_code did not
     * start with `memory-` was ignored outright, so the platform's cached
     * tier silently stopped tracking Lago. Same silent shape as the
     * `memory-scale` → `memory-pro` rename that served paying customers
     * the free tier. Syncing is safe — `syncPlatform` re-reads Lago and is
     * idempotent — so the unknown code is flagged and the sync still runs.
     */
    it('still syncs, and flags the code', () => {
        const action = webhookAction('subscription.updated', 'acme-custom-2027')
        expect(action.sync).toBe(true)
        expect(action.unexpectedPlanCode).toBe('acme-custom-2027')
    })

    it('a missing plan code is flagged rather than swallowed', () => {
        expect(webhookAction('subscription.started', undefined).unexpectedPlanCode)
            .toBe('<missing>')
    })

    it('a known plan code is not flagged', () => {
        for (const code of [
            'memory-free',
            'memory-starter',
            'memory-growth',
            'memory-pro',
            'memory-enterprise',
        ]) {
            expect(webhookAction('subscription.updated', code).unexpectedPlanCode, code)
                .toBeUndefined()
        }
    })
})

describe('signature verification', () => {
    const secret = 'shhh'
    const body = JSON.stringify({ webhook_type: 'subscription.updated' })
    const sign = (payload: string, key = secret) =>
        crypto.createHmac('sha256', key).update(payload).digest('base64')

    it('accepts a correctly signed body', () => {
        expect(verifySignature(body, sign(body), secret)).toBe(true)
    })

    it('accepts the sha256= prefixed form', () => {
        expect(verifySignature(body, `sha256=${sign(body)}`, secret)).toBe(true)
    })

    it('refuses a body signed with the wrong secret', () => {
        expect(verifySignature(body, sign(body, 'wrong'), secret)).toBe(false)
    })

    /**
     * The endpoint is public — it has to be, Lago calls it — so the
     * signature is the ONLY thing standing between the internet and the
     * cap table. An unsigned request that verified would let anyone
     * upgrade themselves.
     */
    it('refuses an unsigned request', () => {
        expect(verifySignature(body, undefined, secret)).toBe(false)
        expect(verifySignature(body, '', secret)).toBe(false)
    })

    it('refuses a tampered body', () => {
        const signature = sign(body)
        const tampered = JSON.stringify({ webhook_type: 'subscription.terminated' })
        expect(verifySignature(tampered, signature, secret)).toBe(false)
    })

    it('refuses garbage that is not valid base64 of the right length', () => {
        expect(verifySignature(body, 'not-a-signature', secret)).toBe(false)
    })
})
