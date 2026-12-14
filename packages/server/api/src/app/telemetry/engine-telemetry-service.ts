import { apId, isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { repoFactory } from '../core/db/repo-factory'

import {
    EngineTelemetryEventEntity,
    type EngineTelemetryEventRow,
} from './engine-telemetry-entity'

const repo = repoFactory(EngineTelemetryEventEntity)

/**
 * Ingest for anonymous engine telemetry.
 *
 * ## The rule this service enforces
 *
 * **Only known vocabulary is stored.** The device already drops what it does
 * not recognise, but the endpoint is public, so anyone can POST anything.
 * Every enumerated field below is checked against a closed set here too, and
 * anything unrecognised becomes `'unknown'` rather than being persisted
 * verbatim. That is what stops a hostile or buggy client from turning this
 * table into free-form storage — the columns are `varchar`, and without this
 * check "tier" would happily hold a paragraph.
 *
 * The two identifier columns are the only fields that accept caller-supplied
 * text, and both are length- and shape-checked at the route.
 *
 * ## Ingest never fails loudly
 *
 * A batch that is malformed is dropped with a log line and a 204, not a 4xx.
 * The device is fire-and-forget by design and cannot act on an error; the
 * only thing a 400 would achieve is a retry loop against a device that has
 * already moved on.
 */

/** Ceiling on one batch, so a single request cannot be used to bulk-insert. */
export const MAX_EVENTS_PER_BATCH = 50

/** Schema versions this server understands. */
const SUPPORTED_SCHEMA_VERSIONS = new Set([1])

/** Mirrors `memory_telemetry::event::EventName`. */
const KNOWN_EVENT_NAMES = new Set([
    'installed',
    'tool_connected',
    'activated',
    'active_day',
    'milestone_connected_one_tool',
    'milestone_wrote_memories',
    'milestone_active_day7',
    'milestone_active_day28',
    'milestone_connected_two_tools',
])

/** Mirrors `memory_telemetry::event::ToolId`. */
const KNOWN_TOOLS = new Set(['claude-code', 'cursor', 'windsurf', 'codex'])

/** Mirrors `memory_telemetry::event::Tier`. */
const KNOWN_TIERS = new Set(['free', 'pro', 'team', 'enterprise', 'unknown'])

/** Mirrors `memory_telemetry::event::CountBucket`. */
const KNOWN_BUCKETS = new Set([
    'zero',
    '1_10',
    '11_100',
    '101_500',
    '501_5000',
    '5000_plus',
])

/** `std::env::consts::OS` / `ARCH` values worth recording. */
const KNOWN_OS = new Set(['macos', 'linux', 'windows', 'freebsd', 'ios', 'android'])
const KNOWN_ARCH = new Set(['x86_64', 'aarch64', 'arm', 'x86'])

export type IncomingEvent = {
    schema_version?: number
    install_id?: string
    customer_id?: string
    name?: string
    occurred_at?: string
    engine_version?: string
    os?: string
    arch?: string
    tier?: string
    tool_count?: number
    tools?: string[]
    memory_count_bucket?: string
    days_since_install?: number
}

export type EngineTelemetryService = {
    ingest(events: IncomingEvent[]): Promise<number>
    eraseInstall(installId: string): Promise<number>
    eraseCustomer(customerId: string): Promise<number>
    exportInstall(installId: string): Promise<EngineTelemetryEventRow[]>
}

export const engineTelemetryService = (log: FastifyBaseLogger): EngineTelemetryService => ({
    /**
     * Persist a batch. Returns how many rows were accepted; events that fail
     * validation are dropped individually so one bad event does not discard a
     * good batch.
     */
    async ingest(events: IncomingEvent[]): Promise<number> {
        const now = new Date().toISOString()
        const rows = events
            .slice(0, MAX_EVENTS_PER_BATCH)
            .map((event) => sanitizeEvent(event, log))
            .filter((fields): fields is SanitizedEvent => !isNil(fields))
            .map((fields): EngineTelemetryEventRow => ({
                id: apId(),
                created: now,
                updated: now,
                ...fields,
            }))

        if (rows.length === 0) return 0
        await repo().save(rows)
        return rows.length
    },

    /**
     * Delete everything held for one install id. The server half of a GDPR
     * erasure request; the device half is `thinkfleet-memory telemetry reset`.
     *
     * Returns the number of rows removed. Deleting an install id that holds
     * nothing is a success, not a 404 — a person exercising an erasure right
     * should never be told "we could not find you", and answering differently
     * for known and unknown ids would leak which ids exist.
     */
    async eraseInstall(installId: string): Promise<number> {
        const result = await repo().delete({ installId })
        const deleted = result.affected ?? 0
        log.info({ installId, deleted }, 'engine telemetry: erased install')
        return deleted
    },

    /**
     * Delete everything linked to a billing customer. Called by the account
     * deletion / DSR path so engine telemetry is covered by the regime that
     * already exists rather than needing a second one.
     *
     * Note this only reaches rows written *after* activation — events from
     * before it carry no customer id, by design. Those are erased by install
     * id, which the user can read off `thinkfleet-memory telemetry status`.
     */
    async eraseCustomer(customerId: string): Promise<number> {
        const result = await repo().delete({ customerId })
        const deleted = result.affected ?? 0
        log.info({ customerId, deleted }, 'engine telemetry: erased customer')
        return deleted
    },

    /** Everything held for one install id — the access half of a DSR. */
    async exportInstall(installId: string): Promise<EngineTelemetryEventRow[]> {
        return repo().find({
            where: { installId },
            order: { occurredAt: 'ASC' },
        })
    },
})

/** Everything a validated event contributes to a row, minus the id and the
 *  received-at timestamps the service stamps on. Split out so the validation
 *  — which is where the "metadata only" guarantee actually lives — is a pure
 *  function that can be tested without a database. */
export type SanitizedEvent = Omit<EngineTelemetryEventRow, 'id' | 'created' | 'updated'>

/**
 * Validate one incoming event, or return null if it cannot be trusted.
 *
 * Every enumerated field is narrowed to a known value. Unknown values become
 * `'unknown'` rather than being rejected outright: a device one version ahead
 * of the server should still register as an active install, and dropping it
 * would silently under-count exactly the users who upgrade fastest.
 *
 * Exported for tests. This function is the boundary that makes a public
 * ingest endpoint safe, so it is worth asserting directly rather than only
 * through a route.
 */
export function sanitizeEvent(
    event: IncomingEvent,
    log: FastifyBaseLogger,
): SanitizedEvent | null {
    const schemaVersion = event.schema_version ?? 0
    if (!SUPPORTED_SCHEMA_VERSIONS.has(schemaVersion)) {
        log.debug({ schemaVersion }, 'engine telemetry: unsupported schema version, dropping')
        return null
    }

    const installId = event.install_id
    if (isNil(installId) || !isUuid(installId)) {
        log.debug('engine telemetry: missing or malformed install id, dropping')
        return null
    }

    const name = event.name
    if (isNil(name) || !KNOWN_EVENT_NAMES.has(name)) {
        log.debug({ name }, 'engine telemetry: unknown event name, dropping')
        return null
    }

    const occurredAt = parseTimestamp(event.occurred_at)
    if (isNil(occurredAt)) {
        log.debug('engine telemetry: missing or malformed occurred_at, dropping')
        return null
    }

    return {
        schemaVersion,
        installId,
        // Only accept a customer id that looks like an ApId. Anything else is
        // either a bug or an attempt to write text into an indexed column.
        customerId: asApId(event.customer_id),
        name,
        occurredAt,
        // Version strings are the one place a short free-ish value is
        // unavoidable; bounded hard and stripped to a version-ish charset.
        engineVersion: sanitizeVersion(event.engine_version),
        os: oneOf(event.os, KNOWN_OS),
        arch: oneOf(event.arch, KNOWN_ARCH),
        tier: oneOf(event.tier, KNOWN_TIERS),
        toolCount: clampCount(event.tool_count),
        tools: Array.isArray(event.tools)
            ? [...new Set(event.tools.filter((t) => KNOWN_TOOLS.has(t)))].sort()
            : [],
        memoryCountBucket: oneOf(event.memory_count_bucket, KNOWN_BUCKETS, 'zero'),
        daysSinceInstall: clampCount(event.days_since_install),
    }
}

function oneOf(
    value: string | undefined,
    allowed: Set<string>,
    fallback = 'unknown',
): string {
    return !isNil(value) && allowed.has(value) ? value : fallback
}

/** Digits, dots and hyphens only, and at most 32 of them. A semver-ish
 *  string cannot smuggle anything through that filter. */
function sanitizeVersion(value: string | undefined): string {
    if (isNil(value)) return 'unknown'
    const cleaned = value.replace(/[^0-9A-Za-z.\-+]/g, '').slice(0, 32)
    return cleaned.length > 0 ? cleaned : 'unknown'
}

/** Non-negative, integral, and bounded well above any real value. */
function clampCount(value: number | undefined): number {
    if (isNil(value) || !Number.isFinite(value)) return 0
    return Math.max(0, Math.min(Math.floor(value), 1_000_000))
}

function parseTimestamp(value: string | undefined): string | null {
    if (isNil(value)) return null
    const parsed = Date.parse(value)
    if (Number.isNaN(parsed)) return null
    // A device clock can be wrong. Accept a wide window but not absurdity, so
    // one broken clock cannot park rows in the year 9999 and distort every
    // range query afterwards.
    const now = Date.now()
    const tenYears = 10 * 365 * 24 * 60 * 60 * 1000
    const oneDay = 24 * 60 * 60 * 1000
    if (parsed < now - tenYears || parsed > now + oneDay) return null
    return new Date(parsed).toISOString()
}

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
    return UUID_RE.test(value)
}

/** ApIds are 21-character nanoids. Anything else is either a bug or an
 *  attempt to write text into an indexed column, so it becomes null — the row
 *  still counts as an anonymous install rather than being linked to something
 *  invented. */
function asApId(value: string | undefined): string | null {
    if (isNil(value)) return null
    return /^[A-Za-z0-9_-]{21}$/.test(value) ? value : null
}
