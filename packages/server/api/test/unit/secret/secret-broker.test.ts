import { describe, expect, it } from 'vitest'

import {
    clampTtlSeconds,
    DEFAULT_TTL_SECONDS,
    grantIsActive,
    MAX_TTL_SECONDS,
    MIN_TTL_SECONDS,
    SecretGrantStatus,
} from '../../../src/app/secret/secret-broker-types'

describe('secrets broker — TTL policy', () => {
    it('defaults when unset or non-finite (never over-grants on bad input)', () => {
        expect(clampTtlSeconds(undefined)).toBe(DEFAULT_TTL_SECONDS)
        expect(clampTtlSeconds(NaN)).toBe(DEFAULT_TTL_SECONDS)
        expect(clampTtlSeconds(Infinity)).toBe(DEFAULT_TTL_SECONDS)
    })

    it('caps above the max (blast-radius bound)', () => {
        expect(clampTtlSeconds(999_999)).toBe(MAX_TTL_SECONDS)
    })

    it('floors below the min', () => {
        expect(clampTtlSeconds(1)).toBe(MIN_TTL_SECONDS)
        expect(clampTtlSeconds(0)).toBe(MIN_TTL_SECONDS)
        expect(clampTtlSeconds(-100)).toBe(MIN_TTL_SECONDS)
    })

    it('passes an in-range value through, floored to whole seconds', () => {
        expect(clampTtlSeconds(600)).toBe(600)
        expect(clampTtlSeconds(600.9)).toBe(600)
    })
})

describe('secrets broker — grant activeness', () => {
    const now = Date.parse('2026-08-09T12:00:00Z')

    it('is active only for a granted, unexpired row', () => {
        expect(
            grantIsActive(
                { status: SecretGrantStatus.GRANTED, expiresAt: new Date(now + 60_000) },
                now,
            ),
        ).toBe(true)
    })

    it('is inactive once expired', () => {
        expect(
            grantIsActive(
                { status: SecretGrantStatus.GRANTED, expiresAt: new Date(now - 1) },
                now,
            ),
        ).toBe(false)
    })

    it('is inactive for denied / revoked / expired statuses regardless of expiry', () => {
        const future = new Date(now + 60_000)
        for (const status of [
            SecretGrantStatus.DENIED,
            SecretGrantStatus.REVOKED,
            SecretGrantStatus.EXPIRED,
        ]) {
            expect(grantIsActive({ status, expiresAt: future }, now)).toBe(false)
        }
    })

    it('is inactive when there is no expiry set', () => {
        expect(
            grantIsActive({ status: SecretGrantStatus.GRANTED, expiresAt: null }, now),
        ).toBe(false)
    })
})
