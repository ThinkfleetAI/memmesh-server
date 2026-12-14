import { describe, expect, it } from 'vitest'

import {
    classifyDbError,
    decodePullCursor,
    encodePullCursor,
    SyncOutcomeBucket,
    SyncRejectionCode,
    SyncRetryableCode,
} from '../../../src/app/chatbot/agent-memory/memory-sync-outcome'

/**
 * The classifier decides whether a failed push costs a round trip or costs the
 * memory. Every case below is a real Postgres SQLSTATE the sync path can
 * raise; the old code funnelled all of them into one free-text `rejected`
 * array, so the engine marked them `conflict` and dropped the row out of the
 * sync loop for good.
 */

function pgError(code: string, message = 'boom'): Error {
    return Object.assign(new Error(message), { code })
}

/** What TypeORM actually throws: the driver error nested AND copied on top. */
function typeormError(code: string, message = 'boom'): Error {
    const driverError = Object.assign(new Error(message), { code })
    return Object.assign(new Error(message), { code, driverError })
}

describe('classifyDbError', () => {
    it('treats connection, resource and intervention classes as retryable', () => {
        for (const code of ['08006', '08003', '53300', '53200', '57014', '57P01']) {
            const c = classifyDbError(pgError(code))
            expect(c.bucket, code).toBe(SyncOutcomeBucket.RETRYABLE)
            expect(c.code, code).toBe(SyncRetryableCode.DB_UNAVAILABLE)
        }
    })

    it('treats serialization failure and deadlock as retryable', () => {
        for (const code of ['40001', '40P01']) {
            const c = classifyDbError(pgError(code))
            expect(c.bucket, code).toBe(SyncOutcomeBucket.RETRYABLE)
            expect(c.code, code).toBe(SyncRetryableCode.SERIALIZATION_FAILURE)
        }
    })

    it('treats data exceptions and constraint violations as permanent', () => {
        // 22007 = invalid datetime format, 23502 = not-null violation. Both
        // mean "this body can never be written as sent"; retrying is a waste.
        expect(classifyDbError(pgError('22007')).bucket).toBe(SyncOutcomeBucket.REJECTED)
        expect(classifyDbError(pgError('22007')).code).toBe(SyncRejectionCode.INVALID_DATA)
        expect(classifyDbError(pgError('23502')).bucket).toBe(SyncOutcomeBucket.REJECTED)
        expect(classifyDbError(pgError('23502')).code).toBe(SyncRejectionCode.CONSTRAINT_VIOLATION)
    })

    it('gives varchar overflow its own code — it is the one a client can fix', () => {
        // Every ApId column on the memory table is varchar(21).
        const c = classifyDbError(pgError('22001', 'value too long for type character varying(21)'))
        expect(c.bucket).toBe(SyncOutcomeBucket.REJECTED)
        expect(c.code).toBe(SyncRejectionCode.VALUE_TOO_LONG)
    })

    it('reads the SQLSTATE through TypeORM\'s QueryFailedError wrapper', () => {
        expect(classifyDbError(typeormError('40001')).code).toBe(SyncRetryableCode.SERIALIZATION_FAILURE)
        expect(classifyDbError(typeormError('23503')).code).toBe(SyncRejectionCode.CONSTRAINT_VIOLATION)
    })

    it('treats driver-level socket failures as retryable', () => {
        for (const code of ['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED']) {
            expect(classifyDbError(pgError(code)).bucket, code).toBe(SyncOutcomeBucket.RETRYABLE)
        }
    })

    it('treats a pool checkout timeout as retryable even with no code at all', () => {
        const err = new Error('Connection terminated due to connection timeout')
        expect(classifyDbError(err).bucket).toBe(SyncOutcomeBucket.RETRYABLE)
        expect(classifyDbError(err).code).toBe(SyncRetryableCode.DB_UNAVAILABLE)
    })

    it('defaults an unrecognised fault to RETRYABLE, never to rejected', () => {
        // The asymmetry is the whole point: a wrongly-retryable error costs a
        // few requests and then becomes a conflict via the client's attempt
        // cap. A wrongly-rejected one deletes the memory from the sync loop
        // with nothing left to retry.
        for (const err of [pgError('XX000'), new Error('who knows'), 'a string', null, undefined, 42]) {
            expect(classifyDbError(err).bucket).toBe(SyncOutcomeBucket.RETRYABLE)
        }
        expect(classifyDbError(pgError('XX000')).code).toBe(SyncRetryableCode.UNKNOWN)
    })

    it('carries the original message through as the human-readable reason', () => {
        expect(classifyDbError(pgError('23505', 'duplicate key')).reason).toBe('duplicate key')
    })
})

describe('pull cursor codec', () => {
    it('round-trips the full (updated, id) sort key', () => {
        const c = encodePullCursor('2026-08-27T10:00:00.000Z', 'aaaaaaaaaaaaaaaaaaaaa')
        expect(decodePullCursor(c)).toEqual({
            updated: '2026-08-27T10:00:00.000Z',
            id: 'aaaaaaaaaaaaaaaaaaaaa',
        })
    })

    it('accepts a legacy timestamp-only cursor from an older server', () => {
        // An engine that has been syncing for a while has one of these in its
        // sync_state table. Throwing on it would stall pull permanently.
        expect(decodePullCursor('2026-08-27T10:00:00.000Z')).toEqual({
            updated: '2026-08-27T10:00:00.000Z',
            id: null,
        })
    })

    it('treats null and empty as "start from the beginning"', () => {
        expect(decodePullCursor(null)).toBeNull()
        expect(decodePullCursor('')).toBeNull()
    })
})
