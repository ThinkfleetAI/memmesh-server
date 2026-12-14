import { apId, MemoryScope, MemoryStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { initializeDatabase } from '../../../../src/app/database'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import {
    memorySyncService,
    SyncMemoryItem,
} from '../../../../src/app/chatbot/agent-memory/memory-sync-service'
import {
    SyncRejectionCode,
    SyncSkipCode,
} from '../../../../src/app/chatbot/agent-memory/memory-sync-outcome'

/**
 * The server half of T6, against a real Postgres (pglite).
 *
 * Three claims from the audit are load-bearing here, and none of them could be
 * settled by reading:
 *
 *   1. the scope guard rejected 100% of engine pushes — CONFIRMED;
 *   2. `created`/`updated` were re-stamped by TypeORM's createDate/updateDate,
 *      so last-write-wins compared the server's clock to the engine's —
 *      REFUTED, see the test below;
 *   3. the last-write-wins no-op was reported as a rejection, which is what
 *      made a single lost response permanently fatal to a row — CONFIRMED.
 *
 * (2) is why this file exists at all. It was the most confidently-argued claim
 * in the audit and it is wrong, and the only thing that could tell you is
 * running it.
 */

const log = {
    info() {}, error() {}, warn() {}, debug() {}, trace() {}, fatal() {}, silent() {},
    child() { return log },
} as unknown as FastifyBaseLogger

const svc = () => memorySyncService(log)

beforeAll(async () => {
    await initializeDatabase({ runMigrations: false }) // pglite runs migrations on connect
})

afterAll(async () => {
    await databaseConnection().destroy()
})

/**
 * What the engine actually puts on the wire, after its own boundary
 * translation has replaced the local `"local"` / cwd-basename scoping with the
 * ApIds this endpoint speaks.
 */
function wireItem(over: Partial<SyncMemoryItem> = {}): SyncMemoryItem {
    const t = '2026-01-02T03:04:05.000Z'
    return {
        id: apId(),
        created: t,
        updated: t,
        platformId: apId(),
        projectId: apId(),
        locationId: null,
        chatbotId: null,
        chatIdentityId: null,
        sessionKey: null,
        type: 'fact',
        content: 'the engine wrote this',
        category: null,
        importance: 7,
        source: 'desktop_runner',
        metadata: { origin: 'mcp' },
        scope: MemoryScope.PROJECT,
        status: MemoryStatus.CONFIRMED,
        confidence: 0.9,
        impact: null,
        supersededById: null,
        confirmedByUserId: null,
        confirmedAt: null,
        negativeRatingCount: 0,
        validFrom: t,
        validTo: null,
        learnedAt: t,
        lastAccessedAt: t,
        lastExtractionAt: null,
        extractionContentHash: null,
        ...over,
    }
}

async function readRow(id: string): Promise<Record<string, unknown>> {
    const rows = (await databaseConnection().query(
        'SELECT * FROM "clawdbot_memory_item" WHERE "id" = $1',
        [id],
    )) as Array<Record<string, unknown>>
    expect(rows).toHaveLength(1)
    return rows[0]
}

const iso = (v: unknown): string => new Date(v as string).toISOString()

describe('push: a memory written through MCP survives the wire', () => {
    it('accepts a correctly-scoped item and stores every field the engine sent', async () => {
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId })

        const res = await svc().upsertItems({ platformId, projectId, deviceId: 'dev-1', items: [item] })

        expect(res.rejected).toEqual([])
        expect(res.retryable).toEqual([])
        expect(res.accepted).toEqual([item.id])

        const row = await readRow(item.id)
        expect(row.content).toBe('the engine wrote this')
        expect(row.type).toBe('fact')
        expect(row.metadata).toEqual({ origin: 'mcp' })
        expect(Number(row.confidence)).toBeCloseTo(0.9, 5)
    })

    it('preserves the CLIENT\'s created/updated verbatim', async () => {
        // The audit predicted this was BROKEN: `BaseColumnSchemaPart` declares
        // both columns createDate/updateDate, which does mean TypeORM owns
        // them. Measured, it was not broken — `UpdateQueryBuilder` only stamps
        // `CURRENT_TIMESTAMP` for a column the caller omitted from the update
        // set, and the engine always sends `updated`. So the old path
        // preserved them by luck of always being handed a value.
        //
        // The hazard is latent rather than absent, which is why the test
        // stays: the moment any caller here omits `updated`, TypeORM
        // substitutes the server's clock and last-write-wins starts comparing
        // two different clocks across devices. The hand-written upsert removes
        // the columns from TypeORM's control entirely, so it cannot come back.
        const platformId = apId()
        const projectId = apId()
        const created = '2020-05-05T05:05:05.000Z'
        const updated = '2021-06-06T06:06:06.000Z'
        const item = wireItem({ platformId, projectId, created, updated })

        await svc().upsertItems({ platformId, projectId, deviceId: 'dev-1', items: [item] })

        const row = await readRow(item.id)
        expect(iso(row.created)).toBe(created)
        expect(iso(row.updated)).toBe(updated)
        // Bi-temporal validity too — the other thing the doc comment promised.
        expect(iso(row.validFrom)).toBe(item.validFrom)
        expect(iso(row.learnedAt)).toBe(item.learnedAt)
    })

    it('reports an identical replay as SKIPPED, not rejected', async () => {
        // The lost-response case: the server committed, the response
        // evaporated, the engine re-sends the same bytes. Under the old
        // response shape this came back as `rejected: older_than_existing`,
        // the engine marked the row `conflict`, and the row left the sync loop
        // forever even though the data was safe.
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId })
        const params = { platformId, projectId, deviceId: 'dev-1', items: [item] }

        expect((await svc().upsertItems(params)).accepted).toEqual([item.id])

        const replay = await svc().upsertItems(params)
        expect(replay.accepted).toEqual([])
        expect(replay.rejected).toEqual([])
        expect(replay.skipped).toEqual([
            { id: item.id, code: SyncSkipCode.ALREADY_CURRENT, reason: expect.any(String) },
        ])
    })

    it('applies a newer edit and skips an older one', async () => {
        const platformId = apId()
        const projectId = apId()
        const base = wireItem({ platformId, projectId, updated: '2026-03-01T00:00:00.000Z', content: 'v1' })
        const params = { platformId, projectId, deviceId: 'dev-1' }

        await svc().upsertItems({ ...params, items: [base] })

        const newer = { ...base, updated: '2026-03-02T00:00:00.000Z', content: 'v2' }
        expect((await svc().upsertItems({ ...params, items: [newer] })).accepted).toEqual([base.id])
        expect((await readRow(base.id)).content).toBe('v2')

        const older = { ...base, updated: '2026-02-01T00:00:00.000Z', content: 'v0' }
        const res = await svc().upsertItems({ ...params, items: [older] })
        expect(res.skipped.map((s) => s.code)).toEqual([SyncSkipCode.ALREADY_CURRENT])
        expect((await readRow(base.id)).content).toBe('v2')
    })

    it('leaves server-derived columns alone across an update', async () => {
        // accessCount / positiveRatingCount / pinned are the server's; a
        // desktop engine has no opinion about them and an upsert that reset
        // them would undo server-side work on every single sync.
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId, updated: '2026-04-01T00:00:00.000Z' })
        const params = { platformId, projectId, deviceId: 'dev-1' }
        await svc().upsertItems({ ...params, items: [item] })

        await databaseConnection().query(
            'UPDATE "clawdbot_memory_item" SET "accessCount" = 9, "pinned" = true WHERE "id" = $1',
            [item.id],
        )
        await svc().upsertItems({
            ...params,
            items: [{ ...item, updated: '2026-04-02T00:00:00.000Z', content: 'edited' }],
        })

        const row = await readRow(item.id)
        expect(row.content).toBe('edited')
        expect(Number(row.accessCount)).toBe(9)
        expect(row.pinned).toBe(true)
    })
})

describe('push: the guards that used to reject 100% of items', () => {
    it('rejects a platform mismatch with a stable code', async () => {
        // This is the shape every MCP-written memory used to arrive in:
        // platformId="local" against a 21-char ApId. The guard is correct —
        // it is a cross-tenant defence — so the fix is on the engine's side of
        // the wire, not here. What changes here is that the refusal now says
        // WHY in a form the client can branch on.
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId: 'local', projectId })

        const res = await svc().upsertItems({ platformId, projectId, deviceId: 'd', items: [item] })
        expect(res.accepted).toEqual([])
        expect(res.rejected).toHaveLength(1)
        expect(res.rejected[0].code).toBe(SyncRejectionCode.PLATFORM_MISMATCH)
    })

    it('rejects a project mismatch with a stable code', async () => {
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId: 'memory-thinkfleet' })

        const res = await svc().upsertItems({ platformId, projectId, deviceId: 'd', items: [item] })
        expect(res.rejected[0].code).toBe(SyncRejectionCode.PROJECT_MISMATCH)
    })

    it('accepts a platform-scoped item with a null projectId', async () => {
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId: null, scope: MemoryScope.PLATFORM })
        const res = await svc().upsertItems({ platformId, projectId, deviceId: 'd', items: [item] })
        expect(res.accepted).toEqual([item.id])
        // Stored under the URL's project so pull can find it again — a row
        // that is written but unpullable is worse than one that is refused.
        expect((await readRow(item.id)).projectId).toBe(projectId)
    })

    it('checks required fields BEFORE scope, so a malformed row never comes back with an empty id', async () => {
        // The old ordering could answer `{ id: '' }`, which matches no local
        // row: the engine's set_sync_status was a no-op and the item was
        // re-pushed and re-rejected on every cycle, forever.
        const platformId = apId()
        const projectId = apId()
        const res = await svc().upsertItems({
            platformId,
            projectId,
            deviceId: 'd',
            items: [wireItem({ platformId: 'local', content: undefined as unknown as string })],
        })
        expect(res.rejected[0].code).toBe(SyncRejectionCode.MISSING_REQUIRED_FIELDS)
        expect(res.rejected[0].id).not.toBe('')
    })

    it('refuses to upsert over another platform\'s row with the same id', async () => {
        // Ids are client-generated and the primary key is not scoped by
        // tenant, so "same id, different platform" is a takeover, not an edit.
        const owner = apId()
        const attacker = apId()
        const projectId = apId()
        const id = apId()

        await svc().upsertItems({
            platformId: owner,
            projectId,
            deviceId: 'd',
            items: [wireItem({ id, platformId: owner, projectId, content: 'owned' })],
        })

        const res = await svc().upsertItems({
            platformId: attacker,
            projectId,
            deviceId: 'd',
            items: [wireItem({
                id,
                platformId: attacker,
                projectId,
                content: 'stolen',
                updated: '2030-01-01T00:00:00.000Z',
            })],
        })

        expect(res.accepted).toEqual([])
        expect(res.rejected[0].code).toBe(SyncRejectionCode.ID_COLLISION)
        const row = await readRow(id)
        expect(row.content).toBe('owned')
        expect(row.platformId).toBe(owner)
    })

    it('judges each item independently — one bad row does not fail the batch', async () => {
        const platformId = apId()
        const projectId = apId()
        const good = wireItem({ platformId, projectId })
        const bad = wireItem({ platformId: 'local', projectId })

        const res = await svc().upsertItems({ platformId, projectId, deviceId: 'd', items: [bad, good] })
        expect(res.accepted).toEqual([good.id])
        expect(res.rejected.map((r) => r.id)).toEqual([bad.id])
    })
})

describe('pull', () => {
    it('returns what was pushed, and a cursor that does not re-deliver it', async () => {
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId, updated: '2026-05-01T00:00:00.000Z' })
        await svc().upsertItems({ platformId, projectId, deviceId: 'd', items: [item] })

        const page = await svc().pullSince({ platformId, projectId, since: null, limit: 100 })
        expect(page.items.map((i) => i.id)).toEqual([item.id])
        expect(page.hasMore).toBe(false)

        const next = await svc().pullSince({ platformId, projectId, since: page.cursor, limit: 100 })
        expect(next.items).toEqual([])
    })

    it('ships every field the engine\'s MemoryItem deserializer requires', async () => {
        // The engine's `MemoryItem` is `#[serde(rename_all = "camelCase")]`
        // with no `#[serde(default)]`, and serde does NOT make a missing
        // `Option` optional. One absent column fails the whole page, and the
        // engine only logs and retries — so pull stalls silently and forever.
        // `SELECT *` used to make that impossible to get wrong; an explicit
        // column list makes it a one-word mistake, hence this list.
        const REQUIRED = [
            'id', 'created', 'updated', 'platformId', 'projectId', 'brainId',
            'locationId', 'chatbotId', 'chatIdentityId', 'sessionKey', 'type',
            'content', 'category', 'importance', 'source', 'metadata', 'scope',
            'status', 'confidence', 'impact', 'supersededById',
            'confirmedByUserId', 'confirmedAt', 'negativeRatingCount',
            'validFrom', 'validTo', 'learnedAt', 'lastAccessedAt',
        ]
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId })
        await svc().upsertItems({ platformId, projectId, deviceId: 'd', items: [item] })

        const page = await svc().pullSince({ platformId, projectId, since: null, limit: 100 })
        for (const field of REQUIRED) {
            expect(page.items[0], field).toHaveProperty(field)
        }
    })

    it('does not ship the embedding blob', async () => {
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId })
        await svc().upsertItems({ platformId, projectId, deviceId: 'd', items: [item] })

        const page = await svc().pullSince({ platformId, projectId, since: null, limit: 100 })
        expect(page.items[0]).not.toHaveProperty('embedding')
    })

    it('does not resurrect archived memories on the desktop', async () => {
        const platformId = apId()
        const projectId = apId()
        const live = wireItem({ platformId, projectId })
        const dead = wireItem({ platformId, projectId })
        await svc().upsertItems({ platformId, projectId, deviceId: 'd', items: [live, dead] })
        await databaseConnection().query(
            'UPDATE "clawdbot_memory_item" SET "archivedAt" = now() WHERE "id" = $1',
            [dead.id],
        )

        const page = await svc().pullSince({ platformId, projectId, since: null, limit: 100 })
        expect(page.items.map((i) => i.id)).toEqual([live.id])
    })

    it('does not skip rows that share one `updated` across a page boundary', async () => {
        // The sort key is (updated, id) but the cursor used to be `updated`
        // alone, and the next query asked for `updated > cursor`. Any row past
        // position `limit` sharing that timestamp — the normal shape of a bulk
        // import or a migration's blanket UPDATE — was skipped permanently.
        const platformId = apId()
        const projectId = apId()
        const sameInstant = '2026-06-06T06:06:06.000Z'
        const items = Array.from({ length: 5 }, () =>
            wireItem({ platformId, projectId, updated: sameInstant }))
        await svc().upsertItems({ platformId, projectId, deviceId: 'd', items })

        const seen: string[] = []
        let cursor: string | null = null
        for (let page = 0; page < 10; page++) {
            const res: Awaited<ReturnType<ReturnType<typeof svc>['pullSince']>> =
                await svc().pullSince({ platformId, projectId, since: cursor, limit: 2 })
            if (res.items.length === 0) {
                break
            }
            seen.push(...res.items.map((i) => i.id))
            cursor = res.cursor
        }

        expect(seen.sort()).toEqual(items.map((i) => i.id).sort())
    })

    it('never leaks another platform\'s rows', async () => {
        const projectId = apId()
        const mine = apId()
        const theirs = apId()
        const a = wireItem({ platformId: mine, projectId })
        const b = wireItem({ platformId: theirs, projectId })
        await svc().upsertItems({ platformId: mine, projectId, deviceId: 'd', items: [a] })
        await svc().upsertItems({ platformId: theirs, projectId, deviceId: 'd', items: [b] })

        const page = await svc().pullSince({ platformId: mine, projectId, since: null, limit: 100 })
        expect(page.items.map((i) => i.id)).toEqual([a.id])
    })
})
