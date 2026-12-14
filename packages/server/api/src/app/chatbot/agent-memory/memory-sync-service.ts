import { ClawdbotMemoryItem, MemoryScope, MemoryStatus, ProjectType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { databaseConnection } from '../../database/database-connection'
import { projectService } from '../../project/project-service'
import {
    classifyDbError,
    decodePullCursor,
    encodePullCursor,
    PushResult,
    SyncItemOutcome,
    SyncOutcomeBucket,
    SyncRejectionCode,
    SyncSkipCode,
} from './memory-sync-outcome'

/**
 * Memory sync service.
 *
 * Backs three engine-facing endpoints:
 *
 *   POST /v1/projects/:projectId/memory/sync/push   — engine pushes a batch
 *   GET  /v1/projects/:projectId/memory/sync/pull   — engine pulls updates
 *   POST /v1/memory/sync/bind                       — engine creates a project
 *
 * The wire format is defined by the Rust engine in
 * `crates/sync/src/lib.rs::{MemoryItemWire, PushRequest, PullResponse,
 * BindRequest}`. We mirror it exactly so the engine doesn't need a
 * schema translation layer.
 *
 * ## Identity
 *
 * Everything here speaks ApIds, in the URL and in the item bodies, and the
 * per-item scope guard below enforces that. The engine's local store speaks a
 * human-readable convention instead (`platformId = "local"`, a cwd basename
 * for `projectId`) and translates in both directions at its sync boundary. We
 * do not know or care about the local vocabulary — but the guard rejecting an
 * unrecognised scope is a real cross-tenant defence, so it stays strict.
 *
 * ## Conflict resolution
 *
 * Last-write-wins on `updated`, compared as the CLIENT wrote it.
 *
 * The upsert is hand-written SQL rather than `repo.save()` for three reasons,
 * in order of how much they matter:
 *
 *  1. **Atomicity.** The old code asked `findOneBy` whether the stored row was
 *     newer, then wrote. Between those two statements another device's push
 *     can land, and the loser silently overwrites the winner. `ON CONFLICT …
 *     WHERE … RETURNING` makes the comparison and the write one statement, and
 *     the returned row is what tells accepted from skipped — no second guess.
 *  2. **Tenancy.** `id` is client-generated and is the bare primary key. The
 *     old `findOneBy({ id })` was not scoped by platform, so a colliding id
 *     let one platform overwrite and then own another's row.
 *  3. **Clock ownership.** `BaseColumnSchemaPart` declares `created`/`updated`
 *     as `createDate`/`updateDate`, i.e. TypeORM's to set. In practice it left
 *     them alone here, because `UpdateQueryBuilder` only substitutes
 *     `CURRENT_TIMESTAMP` for a column the caller omitted and the engine
 *     always sends `updated` — so the audit's claim that they were being
 *     re-stamped is false. But it held by luck of the call shape: one caller
 *     omitting `updated` would silently start ordering two devices by a clock
 *     neither of them wrote. Raw SQL takes the columns out of TypeORM's hands
 *     so the hazard cannot return.
 */

const MAX_PULL_LIMIT = 200
const DEFAULT_PULL_LIMIT = 100

/**
 * Columns the engine owns and we write verbatim. Everything absent from this
 * list is server-derived (`embedding`, `accessCount`, `positiveRatingCount`)
 * or server-governed (`archivedAt`, `pinned`, `brainId`) and must survive a
 * push untouched — a desktop engine has no opinion about any of them, and an
 * upsert that reset them would undo server-side work on every sync.
 */
const SYNCED_COLUMNS = [
    'id',
    'created',
    'updated',
    'platformId',
    'projectId',
    'locationId',
    'chatbotId',
    'chatIdentityId',
    'sessionKey',
    'type',
    'content',
    'category',
    'importance',
    'source',
    'metadata',
    'scope',
    'status',
    'confidence',
    'impact',
    'supersededById',
    'confirmedByUserId',
    'confirmedAt',
    'negativeRatingCount',
    'validFrom',
    'validTo',
    'learnedAt',
    'lastAccessedAt',
    'extractionContentHash',
    'lastExtractionAt',
] as const

/** Per-column Postgres casts. `ds.query` binds everything as text otherwise. */
const COLUMN_CASTS: Record<string, string> = {
    created: '::timestamptz',
    updated: '::timestamptz',
    importance: '::real',
    confidence: '::real',
    negativeRatingCount: '::integer',
    metadata: '::jsonb',
    confirmedAt: '::timestamptz',
    validFrom: '::timestamptz',
    validTo: '::timestamptz',
    learnedAt: '::timestamptz',
    lastAccessedAt: '::timestamptz',
}

/**
 * Columns pull returns. Spelled out rather than `SELECT *` for two reasons:
 * `embedding` is a ~1024-float text blob the engine throws away, up to 200 of
 * them per page; and a column added server-side should not start appearing on
 * the wire without someone deciding it should.
 *
 * `brainId` is here but NOT in {@link SYNCED_COLUMNS}: the engine's
 * `MemoryItem` has the field and its deserializer requires it (serde does not
 * default a missing `Option`), so omitting it fails the whole page and stalls
 * pull silently — but the engine never *sends* one, so a push must leave the
 * server's value alone. Read it, don't write it. The parity test in
 * `memory-sync-roundtrip.test.ts` is what keeps this list honest.
 */
const PULL_COLUMNS = [...SYNCED_COLUMNS, 'brainId'].map((c) => `"${c}"`).join(', ')

/**
 * Inbound shape from the engine. camelCase to match the engine's
 * `MemoryItemWire` after its `#[serde(rename_all = "camelCase")]`.
 *
 * Everything is optional in the worst case (we reject malformed items
 * per-row rather than failing the batch), so the service does its own
 * field-by-field validation.
 */
export type SyncMemoryItem = {
    id: string
    created: string
    updated: string
    platformId: string
    projectId: string | null
    locationId: string | null
    chatbotId: string | null
    chatIdentityId: string | null
    sessionKey: string | null
    type: string
    content: string
    category: string | null
    importance: number
    source: string | null
    metadata: Record<string, unknown> | null
    scope: string
    status: string
    confidence: number
    impact: string | null
    supersededById: string | null
    confirmedByUserId: string | null
    confirmedAt: string | null
    negativeRatingCount: number
    validFrom: string
    validTo: string | null
    learnedAt: string
    lastAccessedAt: string
    lastExtractionAt: string | null
    extractionContentHash: string | null
}

export type { PushResult } from './memory-sync-outcome'

export type PullPage = {
    items: ClawdbotMemoryItem[]
    cursor: string
    hasMore: boolean
}

export type BindResult = {
    platformId: string
    projectId: string
    displayName: string
    created: boolean
}

/**
 * Insert-or-last-write-wins, in one statement.
 *
 * The `WHERE` on the conflict branch is what makes this safe to call twice
 * with the same body, which is exactly what a client does after a lost
 * response:
 *
 *   - `platformId` equality is the tenancy guard. `id` is client-generated and
 *     is the primary key, so without it a client could upsert over — and then
 *     own — a row belonging to another platform.
 *   - `updated <` is last-write-wins. Strict, so a byte-identical replay
 *     writes nothing.
 *
 * `RETURNING id` therefore answers "did this write?" atomically. No row back
 * means either the tenancy guard or the LWW guard fired, and one cheap lookup
 * on that path tells the two apart. The old code asked with a separate
 * `findOneBy` first, which was both an extra round trip and a race.
 *
 * `created` is deliberately not in the update list: it is immutable, and an
 * engine that re-derives it should not be able to rewrite history.
 */
function buildUpsertSql(): string {
    const cols = SYNCED_COLUMNS.map((c) => `"${c}"`).join(', ')
    const values = SYNCED_COLUMNS.map((c, i) => `$${i + 1}${COLUMN_CASTS[c] ?? ''}`).join(', ')
    const updates = SYNCED_COLUMNS
        .filter((c) => c !== 'id' && c !== 'created')
        .map((c) => `"${c}" = EXCLUDED."${c}"`)
        .join(', ')
    return `
        INSERT INTO "clawdbot_memory_item" (${cols})
        VALUES (${values})
        ON CONFLICT ("id") DO UPDATE SET ${updates}
        WHERE "clawdbot_memory_item"."platformId" = EXCLUDED."platformId"
          AND "clawdbot_memory_item"."updated" < EXCLUDED."updated"
        RETURNING "id"
    `
}

const UPSERT_SQL = buildUpsertSql()

const SCOPES = new Set<string>(Object.values(MemoryScope))
const STATUSES = new Set<string>(Object.values(MemoryStatus))

function upsertParams(item: SyncMemoryItem, platformId: string, projectId: string): unknown[] {
    const values: Record<string, unknown> = {
        id: item.id,
        created: item.created,
        updated: item.updated,
        // Normalised to the URL scope rather than echoed from the body. The
        // guard above has already proved they agree; taking the URL's copy
        // means a future relaxation of the guard cannot write a body scope.
        platformId,
        projectId,
        locationId: item.locationId ?? null,
        chatbotId: item.chatbotId ?? null,
        chatIdentityId: item.chatIdentityId ?? null,
        sessionKey: item.sessionKey ?? null,
        type: item.type,
        content: item.content,
        category: item.category ?? null,
        importance: item.importance ?? 5,
        source: item.source ?? null,
        metadata: JSON.stringify(item.metadata ?? {}),
        scope: SCOPES.has(item.scope) ? item.scope : MemoryScope.PROJECT,
        status: STATUSES.has(item.status) ? item.status : MemoryStatus.CONFIRMED,
        confidence: item.confidence ?? 1,
        impact: item.impact ?? null,
        supersededById: item.supersededById ?? null,
        confirmedByUserId: item.confirmedByUserId ?? null,
        confirmedAt: item.confirmedAt ?? null,
        negativeRatingCount: item.negativeRatingCount ?? 0,
        validFrom: item.validFrom,
        validTo: item.validTo ?? null,
        learnedAt: item.learnedAt,
        lastAccessedAt: item.lastAccessedAt,
        extractionContentHash: item.extractionContentHash ?? null,
        lastExtractionAt: item.lastExtractionAt ?? null,
    }
    return SYNCED_COLUMNS.map((c) => values[c])
}

export const memorySyncService = (log: FastifyBaseLogger) => ({
    /**
     * Upsert a batch of memory items the engine pushed. Each item is judged
     * independently — one bad row doesn't fail the batch — and lands in one of
     * four buckets the client can act on. See `memory-sync-outcome.ts` for why
     * four and not two.
     *
     * Engine-generated ids, timestamps, and bi-temporal validity are preserved
     * verbatim. Conflict resolution is last-write-wins by the engine's
     * `updated`.
     */
    async upsertItems(params: {
        platformId: string
        projectId: string
        deviceId: string
        items: SyncMemoryItem[]
    }): Promise<PushResult> {
        const accepted: string[] = []
        const skipped: SyncItemOutcome[] = []
        const retryable: SyncItemOutcome[] = []
        const rejected: SyncItemOutcome[] = []
        const ds = databaseConnection()

        for (const item of params.items) {
            // Shape first. The old order ran the scope guards ahead of this,
            // so an item with an empty id could be reported back as
            // `{ id: '' }` — an id the client cannot match to any local row,
            // which left it pending and re-pushed forever.
            if (!item?.id || !item.type || typeof item.content !== 'string') {
                rejected.push({
                    id: item?.id ?? '',
                    code: SyncRejectionCode.MISSING_REQUIRED_FIELDS,
                    reason: 'missing required fields (id, type, content)',
                })
                continue
            }

            // Scope check: the engine pushes per-project, but its items carry
            // their own platformId/projectId. They MUST match the URL scope —
            // otherwise this is a cross-tenant write attempt or a wire-shape
            // bug. The engine translates its local scoping into ApIds before
            // it sends; if these disagree, that translation failed.
            if (item.platformId !== params.platformId) {
                rejected.push({
                    id: item.id,
                    code: SyncRejectionCode.PLATFORM_MISMATCH,
                    reason: `platform_mismatch (wire=${item.platformId} url=${params.platformId})`,
                })
                continue
            }
            if (item.projectId !== null && item.projectId !== params.projectId) {
                rejected.push({
                    id: item.id,
                    code: SyncRejectionCode.PROJECT_MISMATCH,
                    reason: `project_mismatch (wire=${item.projectId} url=${params.projectId})`,
                })
                continue
            }

            try {
                const written = (await ds.query(
                    UPSERT_SQL,
                    upsertParams(item, params.platformId, params.projectId),
                )) as Array<{ id: string }>

                if (written.length > 0) {
                    accepted.push(item.id)
                    continue
                }

                // Nothing written: either the LWW guard or the tenancy guard.
                // Only reached on the no-op path, so the extra lookup costs
                // nothing in the common case.
                const existing = (await ds.query(
                    'SELECT "platformId" FROM "clawdbot_memory_item" WHERE "id" = $1 LIMIT 1',
                    [item.id],
                )) as Array<{ platformId: string }>

                if (existing.length > 0 && existing[0].platformId !== params.platformId) {
                    rejected.push({
                        id: item.id,
                        code: SyncRejectionCode.ID_COLLISION,
                        reason: 'id already exists under a different platform',
                    })
                    continue
                }

                skipped.push({
                    id: item.id,
                    code: SyncSkipCode.ALREADY_CURRENT,
                    reason: 'server copy is the same or newer',
                })
            }
            catch (err) {
                const classified = classifyDbError(err)
                const outcome: SyncItemOutcome = {
                    id: item.id,
                    code: classified.code,
                    reason: classified.reason,
                }
                if (classified.bucket === SyncOutcomeBucket.RETRYABLE) {
                    retryable.push(outcome)
                }
                else {
                    rejected.push(outcome)
                }
            }
        }

        // The only record of any of this used to be a `warn!` in the engine's
        // log file on the user's laptop. The device is in the payload and was
        // read by nothing; here it is the thing that makes a rejection
        // attributable.
        if (rejected.length > 0) {
            log.warn(
                {
                    deviceId: params.deviceId,
                    platformId: params.platformId,
                    projectId: params.projectId,
                    count: rejected.length,
                    outcomes: rejected.slice(0, 20),
                },
                '[memorySync#push] items permanently rejected',
            )
        }
        if (retryable.length > 0) {
            log.warn(
                {
                    deviceId: params.deviceId,
                    projectId: params.projectId,
                    count: retryable.length,
                    outcomes: retryable.slice(0, 20),
                },
                '[memorySync#push] items deferred for retry',
            )
        }
        log.info(
            {
                deviceId: params.deviceId,
                projectId: params.projectId,
                accepted: accepted.length,
                skipped: skipped.length,
                retryable: retryable.length,
                rejected: rejected.length,
            },
            '[memorySync#push] batch complete',
        )

        return { accepted, skipped, retryable, rejected }
    },

    /**
     * Cursor pagination over `(updated, id)` — the full sort key, not just the
     * timestamp. See {@link encodePullCursor}: a timestamp-only cursor skips
     * rows past the page boundary whenever more than `limit` rows share one
     * `updated`, which is the normal shape of a bulk import.
     *
     * Archived rows are excluded. Every retrieval arm on the server filters
     * `archivedAt IS NULL`; shipping them down to a device as live memories
     * would resurrect them at exactly the layer that has no concept of
     * archival.
     */
    async pullSince(params: {
        platformId: string
        projectId: string
        since: string | null
        limit: number
    }): Promise<PullPage> {
        const limit = Math.min(Math.max(params.limit ?? DEFAULT_PULL_LIMIT, 1), MAX_PULL_LIMIT)
        const ds = databaseConnection()
        const sqlParams: unknown[] = [params.platformId, params.projectId]
        let whereClause = '"platformId" = $1 AND "projectId" = $2 AND "archivedAt" IS NULL'

        const cursor = decodePullCursor(params.since)
        if (cursor !== null) {
            if (cursor.id !== null) {
                sqlParams.push(cursor.updated, cursor.id)
                whereClause += ` AND ("updated" > $${sqlParams.length - 1}::timestamptz
                    OR ("updated" = $${sqlParams.length - 1}::timestamptz AND "id" > $${sqlParams.length}))`
            }
            else {
                sqlParams.push(cursor.updated)
                whereClause += ` AND "updated" > $${sqlParams.length}::timestamptz`
            }
        }
        sqlParams.push(limit + 1)
        const sql = `
            SELECT ${PULL_COLUMNS} FROM "clawdbot_memory_item"
            WHERE ${whereClause}
            ORDER BY "updated" ASC, "id" ASC
            LIMIT $${sqlParams.length}
        `
        const rows = (await ds.query(sql, sqlParams)) as ClawdbotMemoryItem[]

        // We fetched limit+1 to detect a next page. Return at most
        // `limit` and report `hasMore` if the sentinel row was found.
        const hasMore = rows.length > limit
        const items = rows.slice(0, limit)
        const last = items.at(-1)
        const nextCursor = last !== undefined
            ? encodePullCursor(
                new Date(last.updated as unknown as string).toISOString(),
                last.id,
            )
            : (params.since ?? '')

        return { items, cursor: nextCursor, hasMore }
    },

    /**
     * Engine bind: create a new project owned by the authenticated user
     * + return its ids. The engine calls this when its push hits a
     * project that doesn't exist on the server AND binding_policy is
     * "auto_create". Idempotent on `(platformId, ownerId, displayName)`:
     * a second bind for the same triple returns the existing project
     * with `created: false`.
     */
    async bindCwdToNewProject(params: {
        platformId: string
        ownerId: string
        displayName: string
        cwd: string
    }): Promise<BindResult> {
        // Idempotency check by (platform, owner, displayName). Two
        // bind calls for the same triple return the same project. The
        // engine's CWD isn't part of the key because users move
        // working directories around and we don't want each move to
        // mint a new project.
        const ds = databaseConnection()
        const existing = (await ds.query(
            `SELECT "id", "platformId", "ownerId", "displayName"
             FROM "project"
             WHERE "platformId" = $1 AND "ownerId" = $2 AND "displayName" = $3
             LIMIT 1`,
            [params.platformId, params.ownerId, params.displayName],
        )) as Array<{ id: string, platformId: string, ownerId: string, displayName: string }>

        if (existing.length > 0) {
            const match = existing[0]
            return {
                platformId: match.platformId,
                projectId: match.id,
                displayName: match.displayName,
                created: false,
            }
        }
        const created = await projectService.create({
            displayName: params.displayName,
            ownerId: params.ownerId,
            platformId: params.platformId,
            type: ProjectType.PERSONAL,
            externalId: `desktop-${params.cwd.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)}`,
            metadata: { source: 'desktop-bind', cwd: params.cwd } as Record<string, string>,
        })
        return {
            platformId: created.platformId,
            projectId: created.id,
            displayName: created.displayName,
            created: true,
        }
    },
})
