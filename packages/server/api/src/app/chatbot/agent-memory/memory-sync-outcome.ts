/**
 * The vocabulary the push endpoint answers in.
 *
 * The old response was `{ accepted, rejected }`, which forced three unrelated
 * outcomes through one array of free text: "the server already has this",
 * "the database blipped", and "this row can never be written as sent". The
 * engine could only do one thing with that array — mark every id `conflict`,
 * which takes the row out of the push loop permanently. So a single lost
 * response, or a single pool timeout, was indistinguishable from corruption
 * and cost the row forever.
 *
 * Four buckets, because the client has exactly four things it can do:
 *
 *   accepted   → written. Mark synced.
 *   skipped    → not written because it did not need to be. Mark synced.
 *   retryable  → not written, but might be next time. Leave pending, back off.
 *   rejected   → not written, and never will be as sent. Mark conflict.
 *
 * `rejected` deliberately keeps its name so an engine built against the old
 * response still parses this one, and still treats that bucket the way it
 * always did.
 */
export enum SyncOutcomeBucket {
    ACCEPTED = 'accepted',
    SKIPPED = 'skipped',
    RETRYABLE = 'retryable',
    REJECTED = 'rejected',
}

/**
 * ## Why "not entitled" is not a fifth bucket
 *
 * There is a fifth outcome — the caller's plan does not include sync — and it
 * deliberately does NOT appear in this file's arrays. Two reasons, and the
 * second one is fatal to the alternative.
 *
 * **It is not a property of an item.** Every code above answers "what is wrong
 * with THIS row". Entitlement answers "what is true of this ACCOUNT". Reporting
 * it per-item would mean the server inspecting a hundred blameless rows and
 * saying the same thing about each of them.
 *
 * **`retryable` would destroy the data, and a new bucket would too.** A
 * retryable outcome is not retried forever: `plan_push_outcomes` in the engine
 * (crates/sync/src/lib.rs) flips a row to `conflict` once
 * `RETRY_MAX_ATTEMPTS` (12) consecutive attempts have failed — roughly a day.
 * A lapsed subscription outlives a day easily. So filing an entitlement refusal
 * under `retryable` loses the whole queue on day two, which is precisely the
 * silent-loss bug the four buckets were introduced to fix. Adding a fifth
 * ARRAY is no better: an engine built before it exists sees ids it was not told
 * about, and the "mentioned in no bucket" rule treats them as retryable — the
 * same day-two loss, reached by a longer road.
 *
 * **Where it goes instead.** The gate runs BEFORE the batch is examined and
 * refuses the whole request with HTTP 402 (`ErrorCode.FEATURE_DISABLED`; see
 * memory-sync-entitlement.ts). The engine's `SyncClient::push` turns any
 * non-2xx into `SyncError::Server { status, body }`, and the push loop's error
 * arm parks every row in the batch on a jittered backoff with its
 * `sync_status` still `pending` — with no attempt cap on that path. Rows
 * survive a lapse of any length and go out on the first cycle after the plan
 * is restored (within the 1h backoff ceiling).
 *
 * The three outcomes stay distinguishable on the wire:
 *   - malformed  → HTTP 200, id in `rejected`
 *   - try later  → HTTP 200, id in `retryable`; or 5xx / transport failure
 *   - not on a plan that includes sync → HTTP 402, `code: "FEATURE_DISABLED"`
 *
 * Nothing below should grow an entitlement member. The guard test in
 * `memory-sync-entitlement.test.ts` fails if one does.
 */

/**
 * Stable machine-readable outcome codes. The engine branches on these; the
 * accompanying `reason` string is for humans and must never be parsed.
 *
 * Adding a code is safe. Renaming one is a wire break.
 */
export enum SyncRejectionCode {
    /** Item body's platformId disagrees with the authenticated platform. */
    PLATFORM_MISMATCH = 'platform_mismatch',
    /** Item body's projectId disagrees with the URL's project. */
    PROJECT_MISMATCH = 'project_mismatch',
    /** id / type / content missing or of the wrong type. */
    MISSING_REQUIRED_FIELDS = 'missing_required_fields',
    /**
     * The id exists under a different platform. Client-generated ids make this
     * possible in principle; upserting anyway would let one tenant take over
     * another's row.
     */
    ID_COLLISION = 'id_collision',
    /** Postgres class 22 — data exception (unparseable timestamp, overflow). */
    INVALID_DATA = 'invalid_data',
    /** Postgres class 23 — integrity constraint violation. */
    CONSTRAINT_VIOLATION = 'constraint_violation',
    /** Postgres 22001 specifically — a value longer than its varchar. */
    VALUE_TOO_LONG = 'value_too_long',
}

export enum SyncSkipCode {
    /**
     * The server's copy is the same or newer. This is the last-write-wins
     * no-op, not a failure: the row IS on the server. The old code reported it
     * as `older_than_existing` in the rejected array, which is what made every
     * replayed batch fatal.
     */
    ALREADY_CURRENT = 'already_current',
}

export enum SyncRetryableCode {
    /** Postgres class 08 / 53 / 57, and driver-level connection failures. */
    DB_UNAVAILABLE = 'db_unavailable',
    /** Postgres class 40 — serialization failure or deadlock. */
    SERIALIZATION_FAILURE = 'serialization_failure',
    /**
     * Nothing matched. Deliberately retryable: an unclassified fault should
     * cost latency, not data. If it really is permanent the client's attempt
     * cap turns it into a conflict a day later, having lost nothing.
     */
    UNKNOWN = 'unknown_error',
}

export type SyncItemOutcome = {
    id: string
    code: string
    reason: string
}

export type PushResult = {
    accepted: string[]
    skipped: SyncItemOutcome[]
    retryable: SyncItemOutcome[]
    /**
     * Kept as the last bucket in the type for the same reason as in the docs
     * above: an old engine reads this field and only this field.
     */
    rejected: SyncItemOutcome[]
}

type Classified = {
    bucket: SyncOutcomeBucket.RETRYABLE | SyncOutcomeBucket.REJECTED
    code: SyncRetryableCode | SyncRejectionCode
    reason: string
}

/**
 * Driver-level failures that never carry a SQLSTATE because the statement
 * never reached the server. All of them are "try again".
 */
const TRANSIENT_DRIVER_CODES = new Set([
    'ECONNRESET',
    'ECONNREFUSED',
    'EPIPE',
    'ETIMEDOUT',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ENOTFOUND',
])

/**
 * TypeORM wraps driver errors in `QueryFailedError` and copies their own
 * properties onto itself; pg puts the SQLSTATE on `code`. Dig for the first
 * string that looks like one.
 */
function sqlstateOf(err: unknown): string | null {
    if (typeof err !== 'object' || err === null) {
        return null
    }
    const candidates = [
        (err as { code?: unknown }).code,
        ((err as { driverError?: { code?: unknown } }).driverError ?? {}).code,
    ]
    for (const c of candidates) {
        if (typeof c === 'string' && /^[0-9A-Z]{5}$/.test(c)) {
            return c
        }
    }
    return null
}

function driverCodeOf(err: unknown): string | null {
    if (typeof err !== 'object' || err === null) {
        return null
    }
    const candidates = [
        (err as { code?: unknown }).code,
        ((err as { driverError?: { code?: unknown } }).driverError ?? {}).code,
        ((err as { cause?: { code?: unknown } }).cause ?? {}).code,
    ]
    for (const c of candidates) {
        if (typeof c === 'string' && TRANSIENT_DRIVER_CODES.has(c)) {
            return c
        }
    }
    return null
}

function messageOf(err: unknown): string {
    if (err instanceof Error) {
        return err.message
    }
    if (typeof err === 'string') {
        return err
    }
    return 'unknown error'
}

/**
 * Sort a thrown database error into retryable or rejected.
 *
 * By Postgres SQLSTATE class:
 *   08 connection exception       → retryable
 *   40 transaction rollback       → retryable (serialization failure, deadlock)
 *   53 insufficient resources     → retryable (out of memory, too many conns)
 *   57 operator intervention      → retryable (statement timeout, shutdown)
 *   22 data exception             → rejected  (bad timestamp, value too long)
 *   23 integrity constraint       → rejected
 *   anything else                 → retryable
 *
 * The default is the whole point. An unclassified fault that we call
 * `rejected` deletes a memory from the sync loop with no way back; one we call
 * `retryable` costs a handful of requests over a day and then becomes a
 * conflict anyway. The asymmetry is not close.
 */
export function classifyDbError(err: unknown): Classified {
    const reason = messageOf(err)

    const driver = driverCodeOf(err)
    if (driver !== null) {
        return { bucket: SyncOutcomeBucket.RETRYABLE, code: SyncRetryableCode.DB_UNAVAILABLE, reason }
    }

    const sqlstate = sqlstateOf(err)
    if (sqlstate === null) {
        // A pool checkout timeout ("Connection terminated due to connection
        // timeout", "timeout exceeded when trying to connect") arrives as a
        // plain Error with no code at all.
        if (/timeout|connection terminated|connection ended|pool/i.test(reason)) {
            return { bucket: SyncOutcomeBucket.RETRYABLE, code: SyncRetryableCode.DB_UNAVAILABLE, reason }
        }
        return { bucket: SyncOutcomeBucket.RETRYABLE, code: SyncRetryableCode.UNKNOWN, reason }
    }

    // 22001 = string_data_right_truncation. Called out on its own because it
    // is the one permanent failure a client can actually fix (every ApId
    // column here is varchar(21)), so it earns its own code.
    if (sqlstate === '22001') {
        return { bucket: SyncOutcomeBucket.REJECTED, code: SyncRejectionCode.VALUE_TOO_LONG, reason }
    }

    switch (sqlstate.slice(0, 2)) {
        case '08':
        case '53':
        case '57':
            return { bucket: SyncOutcomeBucket.RETRYABLE, code: SyncRetryableCode.DB_UNAVAILABLE, reason }
        case '40':
            return { bucket: SyncOutcomeBucket.RETRYABLE, code: SyncRetryableCode.SERIALIZATION_FAILURE, reason }
        case '22':
            return { bucket: SyncOutcomeBucket.REJECTED, code: SyncRejectionCode.INVALID_DATA, reason }
        case '23':
            return { bucket: SyncOutcomeBucket.REJECTED, code: SyncRejectionCode.CONSTRAINT_VIOLATION, reason }
        default:
            return { bucket: SyncOutcomeBucket.RETRYABLE, code: SyncRetryableCode.UNKNOWN, reason }
    }
}

/**
 * Cursor for the pull endpoint.
 *
 * The sort is `(updated, id)` but the cursor used to be `updated` alone. When
 * more rows share one `updated` value than fit in a page — a bulk import, a
 * backfill, a migration's blanket `UPDATE` — every row past position `limit`
 * with that timestamp is skipped, permanently, because the next query asks for
 * `updated > cursor`. The cursor has to carry the full sort key.
 *
 * Encoded as `<iso>|<id>` so it stays an opaque string to the engine, which
 * stores it verbatim in `sync_state`. A cursor with no `|` is one written by
 * an older server; it degrades to the old timestamp-only behaviour rather than
 * throwing.
 */
export function encodePullCursor(updated: string, id: string): string {
    return `${updated}|${id}`
}

export function decodePullCursor(cursor: string | null): { updated: string, id: string | null } | null {
    if (cursor === null || cursor.length === 0) {
        return null
    }
    const sep = cursor.lastIndexOf('|')
    if (sep === -1) {
        return { updated: cursor, id: null }
    }
    return { updated: cursor.slice(0, sep), id: cursor.slice(sep + 1) }
}
