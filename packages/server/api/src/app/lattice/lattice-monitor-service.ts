import {
    BehaviorPatternKind,
    BehaviorPatternMetadata,
    ClawdbotMemoryItem,
    ContactEventType,
    DayOfWeek,
    MemoryItemType,
    MemoryStatus,
    MonitorStatusResponse,
    MonitorTickResponse,
    PatternBreakEventData,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { Between } from 'typeorm'
import { agentContactEventService } from '../chatbot/agent-contact/agent-contact-event-service'
import { AgentContactEventEntity } from '../chatbot/agent-contact/agent-contact-event-entity'
import { AgentMemoryItemEntity } from '../chatbot/agent-memory/agent-memory-item-entity'
import { repoFactory } from '../core/db/repo-factory'
import { databaseConnection } from '../database/database-connection'
import { nextOccurrenceIso } from './lattice-extractor-algorithms'
import {
    activePatternsGauge,
    breaksEmittedTotal,
    breaksSkippedTotal,
    monitorTickDurationSeconds,
    monitorTicksTotal,
    patternsDueGauge,
    patternsRetiredTotal,
} from './lattice-metrics'

const memoryRepo = repoFactory(AgentMemoryItemEntity)
const eventRepo = repoFactory(AgentContactEventEntity)

const MS_PER_MINUTE = 60_000
const DEFAULT_TOLERANCE_MINUTES = 120
/** After this many consecutive misses, retire the pattern — the contact's
 *  behavior has likely shifted enough that the pattern no longer fits. */
const MAX_CONSECUTIVE_MISSES = 3
/** Per-tick cap to keep the BullMQ job under a few seconds even when many
 *  patterns expire at once (e.g. server downtime + restart). The next
 *  tick (15 min later) drains the rest. */
const MAX_PATTERNS_PER_TICK = 500

/** Postgres advisory lock key — picked from the high bits of CRC32("lattice
 *  monitor"). Stable across deploys; cluster-wide scope (no namespace). */
const LATTICE_MONITOR_LOCK_KEY = 0x1a77ece1

/**
 * Lattice — pattern-break monitor.
 *
 * Runs every 15 min via the LATTICE_PATTERN_MONITOR system job (and on
 * demand via POST /lattice/monitor/tick for testing). Walks every active
 * behavior_pattern memory item whose nextExpectedAt + tolerance has
 * elapsed; for each, checks whether an offsetting PURCHASE event landed
 * inside the expectation window. If not, emits a PATTERN_BREAK contact
 * event — the existing dispatchEventTriggeredRules path picks it up and
 * fires any engagement rules subscribed to eventType=pattern_break.
 *
 * Concurrency safety:
 *   - Top-level pg_try_advisory_lock prevents two replicas from
 *     ticking concurrently. If another worker holds the lock, this
 *     tick is a no-op (BullMQ's repeated-job singleton + this lock
 *     are belt-and-suspenders against double-emit storms).
 *   - Per-pattern claim-then-emit: the metadata UPDATE that rolls
 *     nextExpectedAt forward runs BEFORE the contact-event create.
 *     The UPDATE has a WHERE clause matching the original
 *     nextExpectedAt, so a concurrent ticker can never double-claim
 *     the same window. If the UPDATE affects 0 rows, the emit is
 *     skipped — another worker already handled this slot.
 *   - Crash semantics: claim-then-emit means a crash between the
 *     two operations LOSES the emit (recoverable on next miss) but
 *     can never DUPLICATE an emit (which would be a marketing-spam
 *     incident).
 *
 * Bookkeeping per pattern post-check:
 *   - hit:   reset consecutiveMisses → 0, roll nextExpectedAt forward
 *   - miss:  claim the slot, emit pattern_break, increment counter,
 *            roll forward; after MAX_CONSECUTIVE_MISSES, retire the
 *            pattern (active=false, status=SUPERSEDED) so the next
 *            extraction can replace it without colliding.
 *
 * Tick health (last run timestamp + duration + due count) is held in
 * module-level state. It's lost on restart; that's fine — operators
 * use the next tick's response to confirm liveness.
 */

let lastTickAt: string | null = null
let lastTickDurationMs: number | null = null

export const latticeMonitorService = (log: FastifyBaseLogger) => ({
    async tick(): Promise<MonitorTickResponse> {
        const startedAt = Date.now()

        // Cluster-wide singleton: try-acquire the advisory lock. If
        // another worker has it, this tick is a no-op. The lock is
        // held by a dedicated connection so the actual tick work
        // (which uses the pool) doesn't have to share state with the
        // lock holder.
        const queryRunner = databaseConnection().createQueryRunner()
        await queryRunner.connect()
        try {
            const lockRows = await queryRunner.query(
                'SELECT pg_try_advisory_lock($1) AS acquired',
                [LATTICE_MONITOR_LOCK_KEY],
            )
            const acquired: boolean = lockRows[0]?.acquired ?? false
            if (!acquired) {
                monitorTicksTotal.inc({ outcome: 'skipped' })
                log.info({
                    audit: 'lattice',
                    event: 'monitor.tick.skipped',
                    reason: 'lock_held_by_other_worker',
                }, '[lattice-audit] monitor.tick.skipped — another worker holds the lock')
                return { patternsChecked: 0, breaksEmitted: 0, durationMs: Date.now() - startedAt }
            }

            try {
                const due = await findDuePatterns(MAX_PATTERNS_PER_TICK)

                let breaksEmitted = 0
                for (const pattern of due) {
                    try {
                        const meta = pattern.metadata as BehaviorPatternMetadata | null
                        if (!meta || !meta.nextExpectedAt) continue
                        const broke = await processPattern({ log, pattern, meta })
                        if (broke) breaksEmitted += 1
                    }
                    catch (err) {
                        log.warn({
                            err: err instanceof Error ? err.message : String(err),
                            patternId: pattern.id,
                        }, '[lattice-monitor] failed to process pattern')
                    }
                }

                const durationMs = Date.now() - startedAt
                lastTickAt = new Date().toISOString()
                lastTickDurationMs = durationMs
                monitorTicksTotal.inc({ outcome: 'completed' })
                monitorTickDurationSeconds.observe(durationMs / 1000)

                log.info({
                    patternsChecked: due.length,
                    breaksEmitted,
                    durationMs,
                }, '[lattice-monitor] tick complete')

                return {
                    patternsChecked: due.length,
                    breaksEmitted,
                    durationMs,
                }
            }
            finally {
                // Always release the lock, even on error. If the
                // process crashes before this runs, Postgres releases
                // the lock when the connection drops.
                await queryRunner.query('SELECT pg_advisory_unlock($1)', [LATTICE_MONITOR_LOCK_KEY])
            }
        }
        finally {
            await queryRunner.release()
        }
    },

    async status(): Promise<MonitorStatusResponse> {
        const [patternsDue, activeCount] = await Promise.all([
            countDuePatterns(),
            countActivePatterns(),
        ])
        // Refresh the gauges every status read — they're cheap counts
        // and operators usually pull /lattice/monitor/status before
        // hitting /lattice/metrics anyway. If polling pressure ever
        // becomes a concern, move this into a dedicated 1-min sweep.
        patternsDueGauge.set(patternsDue)
        activePatternsGauge.set(activeCount)
        return {
            lastTickAt,
            lastTickDurationMs,
            patternsDue,
            activePatternCount: activeCount,
        }
    },
})

// ─── Core decision per pattern ───────────────────────────────────────

async function processPattern(params: {
    log: FastifyBaseLogger
    pattern: ClawdbotMemoryItem
    meta: BehaviorPatternMetadata
}): Promise<boolean> {
    const { log, pattern, meta } = params
    const expectedAt = meta.nextExpectedAt
    if (!expectedAt) return false
    const tolerance = (meta.toleranceMinutes ?? DEFAULT_TOLERANCE_MINUTES) * MS_PER_MINUTE

    // Was there an offsetting PURCHASE event in [expectedAt - tolerance, now]?
    // We look back the full tolerance window so an order placed slightly
    // early still resets the streak. Project scope is the natural filter
    // — we never emit cross-project breaks.
    if (!pattern.projectId) return false
    const windowStart = new Date(Date.parse(expectedAt) - tolerance).toISOString()
    const offsetting = await eventRepo().count({
        where: {
            projectId: pattern.projectId,
            contactId: meta.contactId,
            eventType: ContactEventType.PURCHASE,
            occurredAt: Between(windowStart, new Date().toISOString()),
        },
    })

    const nextExpectedAt = rollNextExpectedAt(meta)
    if (offsetting > 0) {
        // Hit: refresh metadata. No emit, so no idempotency concern —
        // a duplicate refresh just reasserts the same state.
        await updatePatternMetadata(pattern, {
            ...meta,
            nextExpectedAt,
            consecutiveMisses: 0,
            lastObservedAt: new Date().toISOString(),
        })
        log.info({
            audit: 'lattice',
            event: 'pattern.refreshed',
            patternMemoryId: pattern.id,
            patternKind: meta.patternKind,
            contactId: meta.contactId,
            projectId: pattern.projectId,
            offsettingEvents: offsetting,
        }, '[lattice-audit] pattern.refreshed')
        return false
    }

    // Miss path. CLAIM-then-emit: roll metadata forward atomically
    // first, only emit the contact event if we won the race. A
    // crashing process between steps loses the emit (recoverable
    // next tick) but cannot duplicate one (which would spam the
    // contact).
    const newMisses = (meta.consecutiveMisses ?? 0) + 1
    const shouldRetire = newMisses >= MAX_CONSECUTIVE_MISSES

    const claimed = await claimEmissionSlot({
        patternId: pattern.id,
        expectedAtNow: expectedAt,
        nextExpectedAt,
        newMisses,
        active: !shouldRetire,
        retire: shouldRetire,
    })
    if (!claimed) {
        breaksSkippedTotal.inc({ kind: meta.patternKind, reason: 'slot_already_claimed' })
        log.info({
            audit: 'lattice',
            event: 'break.skipped',
            patternMemoryId: pattern.id,
            patternKind: meta.patternKind,
            contactId: meta.contactId,
            projectId: pattern.projectId,
            expectedAt,
            reason: 'slot_already_claimed',
        }, '[lattice-audit] break.skipped — another worker handled this window')
        return false
    }

    const breakPayload: PatternBreakEventData = {
        patternMemoryId: pattern.id,
        patternKind: meta.patternKind,
        contactId: meta.contactId,
        expectedAt,
        toleranceMinutes: meta.toleranceMinutes ?? DEFAULT_TOLERANCE_MINUTES,
        patternSummary: pattern.content,
        revenueAtRisk: meta.averageOrderValue,
        revenueAtRiskCurrency: meta.averageOrderCurrency,
        suggestedOffer: meta.suggestedOffer,
        consecutiveMisses: newMisses,
    }

    // dispatchEventTriggeredRules fires inside .create() — engagement
    // rules with triggerConfig.eventType='pattern_break' execute now.
    await agentContactEventService(log).create({
        projectId: pattern.projectId,
        chatbotId: pattern.chatbotId ?? undefined,
        request: {
            contactId: meta.contactId,
            eventType: ContactEventType.PATTERN_BREAK,
            title: pattern.content,
            description: `Missed expected ${meta.patternKind} window`,
            eventData: breakPayload,
            occurredAt: new Date().toISOString(),
            source: 'lattice-monitor',
        },
    })

    breaksEmittedTotal.inc({ kind: meta.patternKind })
    log.info({
        audit: 'lattice',
        event: 'break.emitted',
        patternMemoryId: pattern.id,
        patternKind: meta.patternKind,
        contactId: meta.contactId,
        projectId: pattern.projectId,
        expectedAt,
        consecutiveMisses: newMisses,
        revenueAtRisk: meta.averageOrderValue,
    }, '[lattice-audit] break.emitted')

    if (shouldRetire) {
        patternsRetiredTotal.inc({ kind: meta.patternKind })
        log.info({
            audit: 'lattice',
            event: 'pattern.retired',
            patternMemoryId: pattern.id,
            patternKind: meta.patternKind,
            contactId: meta.contactId,
            projectId: pattern.projectId,
            consecutiveMisses: newMisses,
        }, '[lattice-audit] pattern.retired')
    }

    return true
}

// ─── Atomic slot claim (idempotent emission guard) ───────────────────

/**
 * Atomic claim of a pattern's emission slot. Updates metadata.
 * nextExpectedAt + consecutiveMisses + active in a single SQL
 * statement gated by a WHERE clause matching the original
 * nextExpectedAt — if another worker already moved the pattern
 * forward, our UPDATE affects 0 rows and we return false (don't emit).
 *
 * Returns true iff the UPDATE affected exactly the expected pattern.
 */
async function claimEmissionSlot(params: {
    patternId: string
    expectedAtNow: string
    nextExpectedAt: string | null
    newMisses: number
    active: boolean
    retire: boolean
}): Promise<boolean> {
    const now = new Date().toISOString()
    const sql = `
        UPDATE clawdbot_memory_item
        SET
            "metadata" = jsonb_set(
                jsonb_set(
                    jsonb_set(
                        "metadata",
                        '{nextExpectedAt}', COALESCE($2::jsonb, 'null'::jsonb), true),
                    '{consecutiveMisses}', $3::jsonb, true),
                '{active}', $4::jsonb, true),
            "lastAccessedAt" = $5::timestamptz
            ${params.retire ? `, "status" = 'superseded', "validTo" = $5::timestamptz` : ''}
        WHERE id = $1
          AND ("metadata"->>'nextExpectedAt') = $6
          AND "type" = 'behavior_pattern'
    `
    const args: unknown[] = [
        params.patternId,
        params.nextExpectedAt ? JSON.stringify(params.nextExpectedAt) : null,
        JSON.stringify(params.newMisses),
        JSON.stringify(params.active),
        now,
        params.expectedAtNow,
    ]
    const result = await databaseConnection().query(sql, args)
    // pg returns [rows, count] for UPDATE...RETURNING; without
    // RETURNING, TypeORM returns just the affected count. We don't
    // care about specifics — just that exactly 1 row landed.
    const affected = Array.isArray(result) ? (result[1] as number | undefined) ?? 0 : 0
    return affected === 1
}

// ─── nextExpectedAt rollover ─────────────────────────────────────────

function rollNextExpectedAt(meta: BehaviorPatternMetadata): string | null {
    if (meta.patternKind === BehaviorPatternKind.RECURRING_PURCHASE) {
        const periodDays = meta.cadence?.periodDays
        if (!periodDays || !meta.nextExpectedAt) return null
        return new Date(Date.parse(meta.nextExpectedAt) + periodDays * 86_400_000).toISOString()
    }
    if (meta.patternKind === BehaviorPatternKind.DAY_OF_WEEK) {
        const dow = meta.cadence?.dayOfWeek
        if (dow == null) return null
        return nextOccurrenceIso(new Date(), dow as DayOfWeek, 12, 0, meta.cadence?.timezone)
    }
    // Other patterns either don't have a nextExpectedAt (PRODUCT_PREFERENCE,
    // BUNDLE, CHANNEL_PREFERENCE, SEND_TIME_PREFERENCE) or are
    // monitor-irrelevant (TIME_OF_DAY composes with the others).
    return null
}

async function updatePatternMetadata(
    pattern: ClawdbotMemoryItem,
    meta: BehaviorPatternMetadata,
    retire = false,
): Promise<void> {
    const now = new Date().toISOString()
    await memoryRepo().update(
        { id: pattern.id },
        {
            metadata: meta,
            lastAccessedAt: now,
            ...(retire
                ? {
                    status: MemoryStatus.SUPERSEDED,
                    validTo: now,
                }
                : {}),
        },
    )
}

// ─── Query helpers (Postgres JSONB containment + comparison) ─────────

async function findDuePatterns(limit: number): Promise<ClawdbotMemoryItem[]> {
    // We use a query builder so we can mix the JSONB containment for
    // active=true with a JSONB-cast timestamp comparison for the
    // expiry. The composite (projectId, type) index pre-filters; the
    // JSONB ops run on the slice that survives.
    return memoryRepo().createQueryBuilder('m')
        .where('m."type" = :type', { type: MemoryItemType.BEHAVIOR_PATTERN })
        .andWhere('m."status" = :status', { status: MemoryStatus.CONFIRMED })
        .andWhere(`m."metadata" @> :activeMatch::jsonb`, {
            activeMatch: JSON.stringify({ active: true }),
        })
        .andWhere(`(m."metadata"->>'nextExpectedAt') IS NOT NULL`)
        .andWhere(
            // tolerance defaults to 120 min when absent — mirror DEFAULT_TOLERANCE_MINUTES.
            `(m."metadata"->>'nextExpectedAt')::timestamptz
                + (COALESCE((m."metadata"->>'toleranceMinutes')::int, ${DEFAULT_TOLERANCE_MINUTES}) * interval '1 minute')
                < now()`,
        )
        .orderBy(`(m."metadata"->>'nextExpectedAt')::timestamptz`, 'ASC')
        .limit(limit)
        .getMany()
}

async function countDuePatterns(): Promise<number> {
    return memoryRepo().createQueryBuilder('m')
        .where('m."type" = :type', { type: MemoryItemType.BEHAVIOR_PATTERN })
        .andWhere('m."status" = :status', { status: MemoryStatus.CONFIRMED })
        .andWhere(`m."metadata" @> :activeMatch::jsonb`, {
            activeMatch: JSON.stringify({ active: true }),
        })
        .andWhere(`(m."metadata"->>'nextExpectedAt') IS NOT NULL`)
        .andWhere(
            `(m."metadata"->>'nextExpectedAt')::timestamptz
                + (COALESCE((m."metadata"->>'toleranceMinutes')::int, ${DEFAULT_TOLERANCE_MINUTES}) * interval '1 minute')
                < now()`,
        )
        .getCount()
}

async function countActivePatterns(): Promise<number> {
    return memoryRepo().createQueryBuilder('m')
        .where('m."type" = :type', { type: MemoryItemType.BEHAVIOR_PATTERN })
        .andWhere('m."status" = :status', { status: MemoryStatus.CONFIRMED })
        .andWhere(`m."metadata" @> :activeMatch::jsonb`, {
            activeMatch: JSON.stringify({ active: true }),
        })
        .getCount()
}
