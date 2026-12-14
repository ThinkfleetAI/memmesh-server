import { describe, expect, it } from 'vitest'

import {
    sanitizeEvent,
    type IncomingEvent,
} from '../../../src/app/telemetry/engine-telemetry-service'

/**
 * `POST /v1/telemetry/events` is public — it has to be, because an install
 * that has not activated has no account to authenticate with. That makes this
 * validator the boundary that keeps the table metadata-only: the device
 * already drops vocabulary it does not know, but anyone can POST anything, so
 * the server has to assume nothing about the sender.
 *
 * These tests are the enforcement. They matter most for the cases where a
 * `varchar` column would happily have accepted a paragraph.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const log = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
} as any

function validEvent(overrides: Partial<IncomingEvent> = {}): IncomingEvent {
    return {
        schema_version: 1,
        install_id: '11111111-2222-4333-8444-555555555555',
        name: 'active_day',
        occurred_at: new Date().toISOString(),
        engine_version: '0.1.0',
        os: 'macos',
        arch: 'aarch64',
        tier: 'pro',
        tool_count: 2,
        tools: ['claude-code', 'cursor'],
        memory_count_bucket: '11_100',
        days_since_install: 7,
        ...overrides,
    }
}

describe('engine telemetry sanitize', () => {
    it('accepts a well-formed event unchanged', () => {
        const row = sanitizeEvent(validEvent(), log)
        expect(row).not.toBeNull()
        expect(row!.installId).toBe('11111111-2222-4333-8444-555555555555')
        expect(row!.tier).toBe('pro')
        expect(row!.tools).toEqual(['claude-code', 'cursor'])
        expect(row!.memoryCountBucket).toBe('11_100')
        expect(row!.daysSinceInstall).toBe(7)
    })

    it('drops an event with an unknown name rather than storing free text', () => {
        // The `name` column is indexed. Without this check, a caller could
        // write arbitrary strings straight into it.
        const row = sanitizeEvent(
            validEvent({ name: 'the user said their password is hunter2' }),
            log,
        )
        expect(row).toBeNull()
    })

    it('flattens an unrecognised tier instead of storing it verbatim', () => {
        const row = sanitizeEvent(
            validEvent({ tier: 'a very long string pretending to be a tier' }),
            log,
        )
        expect(row!.tier).toBe('unknown')
    })

    it('flattens unrecognised os and arch', () => {
        const row = sanitizeEvent(
            validEvent({ os: '/Users/someone/secret-project', arch: 'whatever' }),
            log,
        )
        expect(row!.os).toBe('unknown')
        expect(row!.arch).toBe('unknown')
    })

    it('drops unknown tools rather than forwarding them', () => {
        const row = sanitizeEvent(
            validEvent({
                tools: ['claude-code', '/home/me/work/acme-secret-repo', 'cursor'],
            }),
            log,
        )
        expect(row!.tools).toEqual(['claude-code', 'cursor'])
        expect(JSON.stringify(row!.tools)).not.toContain('acme-secret')
    })

    it('dedupes and sorts tools so rows are comparable', () => {
        const row = sanitizeEvent(
            validEvent({ tools: ['cursor', 'claude-code', 'cursor'] }),
            log,
        )
        expect(row!.tools).toEqual(['claude-code', 'cursor'])
    })

    it('falls back to a known bucket for an unrecognised one', () => {
        // Never an exact count: the bucket column must not become a place to
        // smuggle a precise, fingerprinting number.
        const row = sanitizeEvent(
            validEvent({ memory_count_bucket: '4113' }),
            log,
        )
        expect(row!.memoryCountBucket).toBe('zero')
    })

    it('strips anything non-version-like out of engine_version', () => {
        const row = sanitizeEvent(
            validEvent({ engine_version: '0.1.0 /Users/me/proj; DROP TABLE' }),
            log,
        )
        expect(row!.engineVersion).not.toContain('/')
        expect(row!.engineVersion).not.toContain(' ')
        expect(row!.engineVersion.length).toBeLessThanOrEqual(32)
    })

    it('rejects a malformed install id', () => {
        expect(sanitizeEvent(validEvent({ install_id: 'not-a-uuid' }), log)).toBeNull()
        expect(sanitizeEvent(validEvent({ install_id: undefined }), log)).toBeNull()
    })

    it('drops a customer id that is not an ApId', () => {
        // Nulling it is the safe direction: the row still counts as an
        // anonymous install rather than being linked to something invented.
        const row = sanitizeEvent(
            validEvent({ customer_id: 'someone@example.com' }),
            log,
        )
        expect(row!.customerId).toBeNull()
    })

    it('keeps a well-formed customer id', () => {
        const apId = 'abcdefghij0123456789X'
        const row = sanitizeEvent(validEvent({ customer_id: apId }), log)
        expect(row!.customerId).toBe(apId)
    })

    it('leaves customerId null when the install has not activated', () => {
        const row = sanitizeEvent(validEvent(), log)
        expect(row!.customerId).toBeNull()
    })

    it('rejects an unsupported schema version rather than guessing', () => {
        expect(sanitizeEvent(validEvent({ schema_version: 99 }), log)).toBeNull()
        expect(sanitizeEvent(validEvent({ schema_version: undefined }), log)).toBeNull()
    })

    it('rejects a missing or unparseable occurred_at', () => {
        expect(sanitizeEvent(validEvent({ occurred_at: undefined }), log)).toBeNull()
        expect(sanitizeEvent(validEvent({ occurred_at: 'yesterday' }), log)).toBeNull()
    })

    it('rejects an absurd occurred_at so one broken clock cannot skew every range query', () => {
        expect(sanitizeEvent(validEvent({ occurred_at: '9999-01-01T00:00:00Z' }), log)).toBeNull()
        expect(sanitizeEvent(validEvent({ occurred_at: '1970-01-01T00:00:00Z' }), log)).toBeNull()
    })

    it('accepts a plausibly late report from a device that was offline', () => {
        const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
        const row = sanitizeEvent(validEvent({ occurred_at: lastWeek }), log)
        expect(row).not.toBeNull()
        expect(row!.occurredAt).toBe(new Date(lastWeek).toISOString())
    })

    it('clamps counts to something sane', () => {
        const row = sanitizeEvent(
            validEvent({ tool_count: -5, days_since_install: 1e12 }),
            log,
        )
        expect(row!.toolCount).toBe(0)
        expect(row!.daysSinceInstall).toBeLessThanOrEqual(1_000_000)
    })

    it('produces no field holding caller-supplied free text', () => {
        // The load-bearing assertion. Every string field of the result must
        // be either an id we validated the shape of, or a value drawn from a
        // closed set — so a caller stuffing content into every field cannot
        // get any of it stored.
        const poison = 'MEMORY CONTENT: the deploy key is in ~/.ssh/acme_id_rsa'
        const row = sanitizeEvent(
            {
                schema_version: 1,
                install_id: '11111111-2222-4333-8444-555555555555',
                name: 'active_day',
                occurred_at: new Date().toISOString(),
                customer_id: poison,
                engine_version: poison,
                os: poison,
                arch: poison,
                tier: poison,
                tools: [poison],
                memory_count_bucket: poison,
                tool_count: 1,
                days_since_install: 1,
            },
            log,
        )
        expect(row).not.toBeNull()
        const serialized = JSON.stringify(row)
        expect(serialized).not.toContain('MEMORY CONTENT')
        expect(serialized).not.toContain('deploy key')
        expect(serialized).not.toContain('.ssh')
    })
})
