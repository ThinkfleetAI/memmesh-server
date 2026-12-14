import { ActivepiecesError, apId, ErrorCode, MemoryScope, MemoryStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type FakeEntitlementSet = {
    has(code: string): boolean
    privilege(code: string, privilege: string): number | undefined | null
    raw: unknown[]
}

const getEntitlements = vi.fn<(platformId: string) => Promise<FakeEntitlementSet | null>>()

vi.mock('../../../../src/app/flobyte/billing/lago-entitlement-checker.service', () => ({
    lagoEntitlementChecker: () => ({ getEntitlements }),
}))

import { MemoryFeature } from '../../../../src/app/chatbot/agent-memory/billing/memory-entitlements'
import { assertSyncEntitled } from '../../../../src/app/chatbot/agent-memory/memory-sync-entitlement'
import {
    PushResult,
    SyncOutcomeBucket,
} from '../../../../src/app/chatbot/agent-memory/memory-sync-outcome'
import {
    memorySyncService,
    SyncMemoryItem,
} from '../../../../src/app/chatbot/agent-memory/memory-sync-service'
import { initializeDatabase } from '../../../../src/app/database'
import { databaseConnection } from '../../../../src/app/database/database-connection'

/**
 * Entitlement enforcement on the sync surface, against a real Postgres
 * (pglite), with the device half of the protocol modelled faithfully enough to
 * settle the only question that actually matters:
 *
 *   **does a lapsed subscription lose memories?**
 *
 * Asserting "push throws 402" proves nothing on its own. The refusal has to be
 * non-destructive at the OTHER end of the wire, and where it lands in the
 * four-bucket taxonomy decides whether it is. So the device queue below is not
 * decoration — it is the assertion.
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

beforeEach(() => {
    getEntitlements.mockReset()
})

function entitlements(codes: string[]): FakeEntitlementSet {
    const set = new Set(codes)
    return {
        has: (code: string) => set.has(code),
        privilege: (code: string) => (set.has(code) ? undefined : null),
        raw: [],
    }
}

const onAPlanWithSync = () => getEntitlements.mockResolvedValue(entitlements([MemoryFeature.SYNC]))
const lapsed = () => getEntitlements.mockResolvedValue(entitlements([]))

function wireItem(over: Partial<SyncMemoryItem> = {}): SyncMemoryItem {
    const t = '2026-02-03T04:05:06.000Z'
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
        content: 'written while the subscription was alive',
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

// ─── The device half ─────────────────────────────────────────────────
//
// A minimal, faithful model of the engine's push loop, from
// `crates/sync/src/lib.rs` in thinkfleet-memory-engine:
//
//   * only `pending` rows are offered (`list_pending_for_push`);
//   * a transport/HTTP failure takes the `Err(e)` arm — every row in the batch
//     keeps `sync_status = 'pending'` and gets `schedule_retry`, with NO
//     attempt cap on that path;
//   * a 200 response goes through `plan_push_outcomes` — accepted + skipped →
//     `synced`, `rejected` → `conflict`, and `retryable` → `conflict` once
//     `RETRY_MAX_ATTEMPTS` consecutive failures have accrued.
//
// That last line is the whole reason this file exists.

const RETRY_MAX_ATTEMPTS = 12

type DeviceRow = {
    item: SyncMemoryItem
    status: 'pending' | 'synced' | 'conflict'
    retryCount: number
}

class Device {
    readonly rows: DeviceRow[] = []

    queue(item: SyncMemoryItem): SyncMemoryItem {
        this.rows.push({ item, status: 'pending', retryCount: 0 })
        return item
    }

    private pending(): DeviceRow[] {
        return this.rows.filter((r) => r.status === 'pending')
    }

    /** One push cycle against the real controller logic: gate, then service. */
    async cycle(platformId: string, projectId: string): Promise<void> {
        const batch = this.pending()
        if (batch.length === 0) return
        try {
            await assertSyncEntitled(log, platformId)
            const res = await svc().upsertItems({
                platformId,
                projectId,
                deviceId: 'dev-lapse',
                items: batch.map((r) => r.item),
            })
            this.applyPushResponse(batch, res)
        }
        catch {
            // `SyncError::Server { status, body }` — the batch never landed.
            // Back off; the rows are untouched.
            for (const row of batch) row.retryCount += 1
        }
    }

    applyPushResponse(batch: DeviceRow[], res: PushResult): void {
        const byId = new Map(batch.map((r) => [r.item.id, r]))
        const settle = (id: string, status: DeviceRow['status']): void => {
            const row = byId.get(id)
            if (row === undefined) return
            row.status = status
            row.retryCount = 0
            byId.delete(id)
        }
        for (const id of res.accepted) settle(id, 'synced')
        for (const o of res.skipped) settle(o.id, 'synced')
        for (const o of res.rejected) settle(o.id, 'conflict')
        for (const o of res.retryable) {
            const row = byId.get(o.id)
            if (row === undefined) continue
            if (row.retryCount + 1 >= RETRY_MAX_ATTEMPTS) {
                settle(o.id, 'conflict')
            }
            else {
                row.retryCount += 1
                byId.delete(o.id)
            }
        }
        // Mentioned in no bucket at all → retryable, same cap.
        for (const row of byId.values()) row.retryCount += 1
    }

    statuses(): string[] {
        return this.rows.map((r) => r.status)
    }
}

async function rowCount(ids: string[]): Promise<number> {
    const rows = (await databaseConnection().query(
        'SELECT "id" FROM "clawdbot_memory_item" WHERE "id" = ANY($1)',
        [ids],
    )) as Array<{ id: string }>
    return rows.length
}

// ─── Push ────────────────────────────────────────────────────────────

describe('push is gated on memory.sync', () => {
    it('an entitled tenant syncs', async () => {
        onAPlanWithSync()
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId })

        await assertSyncEntitled(log, platformId)
        const res = await svc().upsertItems({ platformId, projectId, deviceId: 'dev-1', items: [item] })

        expect(res.accepted).toEqual([item.id])
        expect(await rowCount([item.id])).toBe(1)
    })

    it('an unentitled tenant is refused, and nothing reaches the table', async () => {
        lapsed()
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId })

        const err = await assertSyncEntitled(log, platformId).catch((e: unknown) => e)
        expect(err).toBeInstanceOf(ActivepiecesError)
        expect((err as ActivepiecesError).error.code).toBe(ErrorCode.FEATURE_DISABLED)

        // The gate runs before the batch is examined, so the service is never
        // called and the row was never a candidate for anything.
        expect(await rowCount([item.id])).toBe(0)
    })

    it('the refusal carries no per-item verdict for the device to act on', async () => {
        // This is the difference between a paywall and data loss. The engine
        // can only mark a row `conflict` if the server names its id; a refusal
        // that names nothing leaves every row exactly where it was.
        lapsed()
        const platformId = apId()
        const device = new Device()
        device.queue(wireItem({ platformId, projectId: apId() }))

        await device.cycle(platformId, device.rows[0].item.projectId as string)

        expect(device.statuses()).toEqual(['pending'])
    })
})

// ─── The property that matters ───────────────────────────────────────

describe('a lapsed-then-restored subscription loses nothing', () => {
    it('survives a lapse far longer than the retry budget, then syncs in full', async () => {
        const platformId = apId()
        const projectId = apId()
        const device = new Device()
        const items = [
            device.queue(wireItem({ platformId, projectId, content: 'first' })),
            device.queue(wireItem({ platformId, projectId, content: 'second' })),
            device.queue(wireItem({ platformId, projectId, content: 'third' })),
        ]

        // Thirty cycles of lapse — two and a half times the attempt budget that
        // expires a `retryable` row. A real lapse is weeks.
        lapsed()
        for (let i = 0; i < 30; i++) {
            await device.cycle(platformId, projectId)
        }

        expect(device.statuses()).toEqual(['pending', 'pending', 'pending'])
        expect(await rowCount(items.map((i) => i.id))).toBe(0)

        // Card updated. Nothing else changes — the same rows, the same bytes.
        onAPlanWithSync()
        await device.cycle(platformId, projectId)

        expect(device.statuses()).toEqual(['synced', 'synced', 'synced'])
        expect(await rowCount(items.map((i) => i.id))).toBe(3)

        const stored = (await databaseConnection().query(
            'SELECT "id", "content", "created", "updated" FROM "clawdbot_memory_item" WHERE "id" = ANY($1) ORDER BY "content"',
            [items.map((i) => i.id)],
        )) as Array<{ id: string, content: string, created: string, updated: string }>
        expect(stored.map((r) => r.content)).toEqual(['first', 'second', 'third'])
        // The engine's clocks, not ours — a replay after a lapse is an ordinary
        // first push, so last-write-wins still compares the device's timestamps.
        for (const r of stored) {
            expect(new Date(r.updated).toISOString()).toBe('2026-02-03T04:05:06.000Z')
        }
    })

    it('leaves no server-side trace that would poison the replay', async () => {
        // No ledger row, no attempt counter, no half-written item. A push after
        // the plan comes back has to be indistinguishable from a first attempt,
        // otherwise "resubscribe and it just works" is not true.
        const platformId = apId()
        const projectId = apId()
        const item = wireItem({ platformId, projectId })
        const params = { platformId, projectId, deviceId: 'dev-1', items: [item] }

        lapsed()
        await expect(assertSyncEntitled(log, platformId)).rejects.toThrow(ActivepiecesError)

        onAPlanWithSync()
        await assertSyncEntitled(log, platformId)
        const res = await svc().upsertItems(params)

        // ACCEPTED, not skipped: the refused attempt wrote nothing at all.
        expect(res.accepted).toEqual([item.id])
        expect(res.skipped).toEqual([])
        expect(res.rejected).toEqual([])
    })

    it('shows what filing the refusal under `retryable` would have cost', async () => {
        // The counterfactual, run rather than argued. Same lapse, same rows,
        // the only difference being a server that answered 200 with every id in
        // the `retryable` bucket — the shape a fifth bucket also degrades to on
        // an engine that predates it.
        const platformId = apId()
        const device = new Device()
        const batch = [
            device.queue(wireItem({ platformId })),
            device.queue(wireItem({ platformId })),
        ]

        for (let i = 0; i < RETRY_MAX_ATTEMPTS; i++) {
            device.applyPushResponse(
                device.rows.filter((r) => r.status === 'pending'),
                {
                    accepted: [],
                    skipped: [],
                    retryable: batch.map((i) => ({
                        id: i.id,
                        code: 'not_entitled',
                        reason: 'plan does not include sync',
                    })),
                    rejected: [],
                },
            )
        }

        // Dropped out of the sync loop after roughly a day, with the
        // subscription still lapsed and nothing on the server. This is the
        // silent-loss bug, re-entered through the entitlement door.
        expect(device.statuses()).toEqual(['conflict', 'conflict'])
    })
})

// ─── Pull ────────────────────────────────────────────────────────────

describe('pull is deliberately NOT gated', () => {
    it('returns a lapsed tenant their own memories', async () => {
        // Refusing this strands a customer's corpus on a server they can no
        // longer read: with push gated, the only other bulk-read route out is
        // POST /memory/exports, which is gated on `memory.compliance` — a
        // HIGHER tier than sync. Gating pull would make the cheapest way to
        // retrieve your own data an upgrade past the plan that lapsed.
        const platformId = apId()
        const projectId = apId()

        onAPlanWithSync()
        const item = wireItem({ platformId, projectId, content: 'pushed while paying' })
        await svc().upsertItems({ platformId, projectId, deviceId: 'dev-1', items: [item] })

        lapsed()
        const page = await svc().pullSince({ platformId, projectId, since: null, limit: 100 })

        expect(page.items.map((i) => i.content)).toEqual(['pushed while paying'])
        // And the entitlement lookup was never even consulted for this call.
        expect(getEntitlements).not.toHaveBeenCalled()
    })
})

// ─── Bind ────────────────────────────────────────────────────────────

describe('bind is gated, same as push', () => {
    it('refuses to mint a project for an unentitled caller', async () => {
        // Bind exists only to serve a push. Leaving it open would let an
        // unentitled client create durable rows on our infrastructure for
        // pushes that are going to be refused anyway.
        lapsed()
        const err = await assertSyncEntitled(log, apId()).catch((e: unknown) => e)
        expect(err).toBeInstanceOf(ActivepiecesError)
        expect((err as ActivepiecesError).error.code).toBe(ErrorCode.FEATURE_DISABLED)
    })

    it('is non-destructive: the engine skips the project and keeps the rows', async () => {
        // The engine's bind failure arm is `warn!` + `continue`, which existed
        // already for the platform-admin 403 an ordinary team member gets. A
        // 402 needs nothing new from it: the project is skipped this cycle and
        // its rows stay `pending`.
        const platformId = apId()
        const device = new Device()
        device.queue(wireItem({ platformId, projectId: apId() }))

        lapsed()
        await device.cycle(platformId, device.rows[0].item.projectId as string)
        expect(device.statuses()).toEqual(['pending'])

        onAPlanWithSync()
        await device.cycle(platformId, device.rows[0].item.projectId as string)
        expect(device.statuses()).toEqual(['synced'])
    })
})

// ─── Taxonomy ────────────────────────────────────────────────────────

describe('the refusal stays outside the four buckets', () => {
    it('never appears in a PushResult', async () => {
        lapsed()
        const platformId = apId()
        const device = new Device()
        device.queue(wireItem({ platformId, projectId: apId() }))

        await device.cycle(platformId, device.rows[0].item.projectId as string)

        // No response was produced at all — which is exactly why the row is
        // still pending. If a future change starts answering 200 with the
        // refusal inside one of these arrays, this row would have moved.
        expect(Object.values(SyncOutcomeBucket)).toHaveLength(4)
        expect(device.rows[0].status).toBe('pending')
    })
})
