import {
    BehaviorPatternKind,
    BehaviorPatternMetadata,
    ClawdbotMemoryItem,
    ContactEventType,
    MemoryItemType,
    MemoryStatus,
    PatternAtRiskEventData,
    PredictionTickResponse,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { agentContactEventService } from '../chatbot/agent-contact/agent-contact-event-service'
import { AgentContactEventEntity } from '../chatbot/agent-contact/agent-contact-event-entity'
import { AgentMemoryItemEntity } from '../chatbot/agent-memory/agent-memory-item-entity'
import { repoFactory } from '../core/db/repo-factory'
import { databaseConnection } from '../database/database-connection'
import {
    atRiskEmittedTotal,
    atRiskSkippedTotal,
    predictionTickDurationSeconds,
    predictionTicksTotal,
} from './lattice-metrics'

const memoryRepo = repoFactory(AgentMemoryItemEntity)
const eventRepo = repoFactory(AgentContactEventEntity)

const MS_PER_DAY = 86_400_000

/** Heuristic-v1 thresholds. Tuned conservatively — false positives
 *  spam customers, false negatives just miss the pre-emptive window
 *  (the regular monitor still catches the actual break). */
const RISK_EMIT_THRESHOLD = 0.6
/** How far ahead we look for "soon to fire" patterns. Beyond 5 days,
 *  the engagement decay signal is noisy + the operator has plenty of
 *  natural runway. */
const MAX_LOOKAHEAD_DAYS = 5
/** Per-tick cap — daily schedule means we have all day to drain a
 *  big project; this just bounds a single connection's work. */
const MAX_PATTERNS_PER_TICK = 1000
/** Postgres advisory lock key — different from the monitor's
 *  (0x1a77ece1) so the two ticks don't block each other. */
const LATTICE_PREDICTION_LOCK_KEY = 0x1a77ece2
/** Engagement-decay lookback window (days). */
const ENGAGEMENT_RECENT_DAYS = 14
const ENGAGEMENT_BASELINE_DAYS = 60

/**
 * Lattice — pre-emptive break prediction (PPA-41 claim 3).
 *
 * Runs DAILY (vs the break monitor's 15-min cadence) and scores
 * every active behavior_pattern whose nextExpectedAt is in the
 * upcoming MAX_LOOKAHEAD_DAYS window. For each, computes a
 * heuristic risk score:
 *
 *   riskScore = engagementDecay * 0.5
 *             + purchaseDelay   * 0.3
 *             + proximityToExpected * 0.2
 *
 * - engagementDecay:    1 - (recent 14d engagement count / 2)
 *                       / (60d-baseline weekly average). High when
 *                       the customer's open/click rate has dropped
 *                       relative to their normal.
 * - purchaseDelay:      max(0, days since last purchase - expected
 *                       interval) / expected interval. Only meaningful
 *                       for RECURRING_PURCHASE patterns.
 * - proximityToExpected: 1 - (daysUntilExpected / MAX_LOOKAHEAD_DAYS).
 *                        Risk grows as the predicted fire approaches.
 *
 * Above RISK_EMIT_THRESHOLD → emit a PATTERN_AT_RISK contact event
 * via the same dispatchEventTriggeredRules path as PATTERN_BREAK.
 * Engagement rules with eventType='pattern_at_risk' fire automatically.
 *
 * Idempotent emission: per-pattern claim-then-emit using a metadata
 * marker `lastAtRiskEmittedFor` set to the expectedAt timestamp the
 * emission targeted. A second tick that observes the same pattern at
 * the same expectedAt skips the emit. Re-emit is unlocked only when
 * the pattern's nextExpectedAt rolls forward (i.e. after the monitor
 * processes the actual break or hit).
 *
 * This file ships the heuristic v1. v2 swaps the score function for
 * a leading-signal classifier trained on historical pattern_break
 * events — the surrounding plumbing (tick, claim-emit, audit, metrics)
 * stays unchanged.
 */

let lastTickAt: string | null = null
let lastTickDurationMs: number | null = null

export const latticePredictionService = (log: FastifyBaseLogger) => ({
    async tick(): Promise<PredictionTickResponse> {
        const startedAt = Date.now()
        const queryRunner = databaseConnection().createQueryRunner()
        await queryRunner.connect()
        try {
            const lockRows = await queryRunner.query(
                'SELECT pg_try_advisory_lock($1) AS acquired',
                [LATTICE_PREDICTION_LOCK_KEY],
            )
            const acquired: boolean = lockRows[0]?.acquired ?? false
            if (!acquired) {
                predictionTicksTotal.inc({ outcome: 'skipped' })
                log.info({
                    audit: 'lattice',
                    event: 'prediction.tick.skipped',
                    reason: 'lock_held_by_other_worker',
                }, '[lattice-audit] prediction.tick.skipped')
                return {
                    patternsScored: 0,
                    atRiskEmitted: 0,
                    skippedAlreadyClaimed: 0,
                    durationMs: Date.now() - startedAt,
                }
            }

            try {
                const candidates = await findScoringCandidates(MAX_PATTERNS_PER_TICK)
                let atRiskEmitted = 0
                let skippedAlreadyClaimed = 0

                for (const pattern of candidates) {
                    try {
                        const meta = pattern.metadata as BehaviorPatternMetadata | null
                        if (!meta || !meta.nextExpectedAt) continue
                        const result = await scoreAndMaybeEmit({ log, pattern, meta })
                        if (result === 'emitted') atRiskEmitted += 1
                        if (result === 'claim_lost') skippedAlreadyClaimed += 1
                    }
                    catch (err) {
                        log.warn({
                            err: err instanceof Error ? err.message : String(err),
                            patternId: pattern.id,
                        }, '[lattice-prediction] failed to score pattern')
                    }
                }

                const durationMs = Date.now() - startedAt
                lastTickAt = new Date().toISOString()
                lastTickDurationMs = durationMs
                predictionTicksTotal.inc({ outcome: 'completed' })
                predictionTickDurationSeconds.observe(durationMs / 1000)

                log.info({
                    audit: 'lattice',
                    event: 'prediction.tick.complete',
                    patternsScored: candidates.length,
                    atRiskEmitted,
                    skippedAlreadyClaimed,
                    durationMs,
                }, '[lattice-audit] prediction.tick.complete')

                return {
                    patternsScored: candidates.length,
                    atRiskEmitted,
                    skippedAlreadyClaimed,
                    durationMs,
                }
            }
            finally {
                await queryRunner.query('SELECT pg_advisory_unlock($1)', [LATTICE_PREDICTION_LOCK_KEY])
            }
        }
        finally {
            await queryRunner.release()
        }
    },

    /** For operator status / health. lastTickAt is null until the
     *  first tick fires. */
    status() {
        return { lastTickAt, lastTickDurationMs }
    },
})

// ─── Scoring + emission ──────────────────────────────────────────────

type ProcessOutcome = 'emitted' | 'below_threshold' | 'claim_lost' | 'invalid'

async function scoreAndMaybeEmit(params: {
    log: FastifyBaseLogger
    pattern: ClawdbotMemoryItem
    meta: BehaviorPatternMetadata
}): Promise<ProcessOutcome> {
    const { log, pattern, meta } = params
    if (!pattern.projectId || !meta.nextExpectedAt) return 'invalid'

    const now = Date.now()
    const expectedAtMs = Date.parse(meta.nextExpectedAt)
    const daysUntilExpected = (expectedAtMs - now) / MS_PER_DAY
    if (daysUntilExpected <= 0 || daysUntilExpected > MAX_LOOKAHEAD_DAYS) {
        // The monitor (post-due) handles past-due patterns. Beyond the
        // lookahead window the signals are too noisy to emit on.
        return 'invalid'
    }

    // Don't double-emit for the same expectedAt window. The
    // `lastAtRiskEmittedFor` marker on metadata holds the expectedAt
    // ISO string of the most recent emit; if it matches the current
    // expectedAt, this tick is a no-op.
    const previouslyEmittedFor = (meta as BehaviorPatternMetadata & { lastAtRiskEmittedFor?: string }).lastAtRiskEmittedFor
    if (previouslyEmittedFor === meta.nextExpectedAt) {
        atRiskSkippedTotal.inc({ kind: meta.patternKind, reason: 'already_emitted_for_window' })
        return 'claim_lost'
    }

    const factors = await computeRiskFactors({
        projectId: pattern.projectId,
        contactId: meta.contactId,
        meta,
        nowMs: now,
        expectedAtMs,
    })

    const riskScore = clamp01(
        factors.engagementDecay * 0.5
        + factors.purchaseDelay * 0.3
        + factors.proximityToExpected * 0.2,
    )

    if (riskScore < RISK_EMIT_THRESHOLD) {
        atRiskSkippedTotal.inc({ kind: meta.patternKind, reason: 'below_threshold' })
        return 'below_threshold'
    }

    // Claim-then-emit: write the lastAtRiskEmittedFor marker
    // conditionally on it not having been set already for this
    // expectedAt window. Same pattern as the monitor.
    const claimed = await claimAtRiskEmissionSlot({
        patternId: pattern.id,
        expectedAtNow: meta.nextExpectedAt,
    })
    if (!claimed) {
        atRiskSkippedTotal.inc({ kind: meta.patternKind, reason: 'slot_already_claimed' })
        return 'claim_lost'
    }

    const horizonDays = Math.max(0, Math.ceil(daysUntilExpected))
    const payload: PatternAtRiskEventData = {
        patternMemoryId: pattern.id,
        patternKind: meta.patternKind,
        contactId: meta.contactId,
        expectedAt: meta.nextExpectedAt,
        horizonDays,
        riskScore,
        riskFactors: factors,
        patternSummary: pattern.content,
        revenueAtRisk: meta.averageOrderValue,
        revenueAtRiskCurrency: meta.averageOrderCurrency,
        suggestedOffer: meta.suggestedOffer,
    }

    await agentContactEventService(log).create({
        projectId: pattern.projectId,
        chatbotId: pattern.chatbotId ?? undefined,
        request: {
            contactId: meta.contactId,
            eventType: ContactEventType.PATTERN_AT_RISK,
            title: `${meta.patternKind} predicted to break in ~${horizonDays}d`,
            description: pattern.content,
            eventData: payload,
            occurredAt: new Date().toISOString(),
            source: 'lattice-prediction',
        },
    })

    atRiskEmittedTotal.inc({ kind: meta.patternKind, horizon_bucket: bucketHorizon(horizonDays) })
    log.info({
        audit: 'lattice',
        event: 'at_risk.emitted',
        patternMemoryId: pattern.id,
        patternKind: meta.patternKind,
        contactId: meta.contactId,
        projectId: pattern.projectId,
        expectedAt: meta.nextExpectedAt,
        horizonDays,
        riskScore: Number(riskScore.toFixed(3)),
        engagementDecay: Number(factors.engagementDecay.toFixed(3)),
        purchaseDelay: Number(factors.purchaseDelay.toFixed(3)),
        proximityToExpected: Number(factors.proximityToExpected.toFixed(3)),
    }, '[lattice-audit] at_risk.emitted')

    return 'emitted'
}

interface RiskFactors {
    engagementDecay: number
    purchaseDelay: number
    proximityToExpected: number
}

async function computeRiskFactors(params: {
    projectId: string
    contactId: string
    meta: BehaviorPatternMetadata
    nowMs: number
    expectedAtMs: number
}): Promise<RiskFactors> {
    const { projectId, contactId, meta, nowMs, expectedAtMs } = params

    // Engagement decay — compare last 14d vs prior 60d weekly average.
    const recentSince = new Date(nowMs - ENGAGEMENT_RECENT_DAYS * MS_PER_DAY).toISOString()
    const baselineSince = new Date(nowMs - ENGAGEMENT_BASELINE_DAYS * MS_PER_DAY).toISOString()
    const baselineUntil = recentSince
    const [recentRedeemed, recentInteraction, baselineRedeemed, baselineInteraction] = await Promise.all([
        countContactEvents(projectId, contactId, ContactEventType.CAMPAIGN_REDEEMED, recentSince),
        countContactEvents(projectId, contactId, ContactEventType.INTERACTION, recentSince),
        countContactEvents(projectId, contactId, ContactEventType.CAMPAIGN_REDEEMED, baselineSince, baselineUntil),
        countContactEvents(projectId, contactId, ContactEventType.INTERACTION, baselineSince, baselineUntil),
    ])
    const recentEngagementRate = (recentRedeemed + recentInteraction) / 2 // per-week
    const baselineWeeks = (ENGAGEMENT_BASELINE_DAYS - ENGAGEMENT_RECENT_DAYS) / 7
    const baselineWeeklyRate = baselineWeeks > 0
        ? (baselineRedeemed + baselineInteraction) / baselineWeeks
        : 0
    const engagementDecay = baselineWeeklyRate > 0
        ? clamp01(1 - recentEngagementRate / baselineWeeklyRate)
        : 0 // No baseline → can't say it's decayed.

    // Purchase delay — only meaningful for RECURRING_PURCHASE patterns
    // with a known periodDays.
    let purchaseDelay = 0
    if (meta.patternKind === BehaviorPatternKind.RECURRING_PURCHASE
        && meta.cadence?.periodDays) {
        const lastPurchase = await getLatestEvent(projectId, contactId, ContactEventType.PURCHASE)
        if (lastPurchase) {
            const daysSinceLast = (nowMs - Date.parse(lastPurchase.occurredAt)) / MS_PER_DAY
            const expectedInterval = meta.cadence.periodDays
            purchaseDelay = clamp01(Math.max(0, daysSinceLast - expectedInterval) / expectedInterval)
        }
    }

    // Proximity — 1.0 when fire is right now, 0 when fire is at the
    // far edge of the lookahead window. Squared to weight imminent
    // patterns more heavily than just-entered-window ones.
    const daysUntil = (expectedAtMs - nowMs) / MS_PER_DAY
    const linearProximity = clamp01(1 - daysUntil / MAX_LOOKAHEAD_DAYS)
    const proximityToExpected = linearProximity * linearProximity

    return { engagementDecay, purchaseDelay, proximityToExpected }
}

async function countContactEvents(
    projectId: string,
    contactId: string,
    eventType: ContactEventType,
    since: string,
    until?: string,
): Promise<number> {
    let qb = eventRepo().createQueryBuilder('e')
        .where('e."projectId" = :projectId', { projectId })
        .andWhere('e."contactId" = :contactId', { contactId })
        .andWhere('e."eventType" = :eventType', { eventType })
        .andWhere('e."occurredAt" >= :since', { since })
    if (until) {
        qb = qb.andWhere('e."occurredAt" < :until', { until })
    }
    return qb.getCount()
}

async function getLatestEvent(
    projectId: string,
    contactId: string,
    eventType: ContactEventType,
): Promise<{ occurredAt: string } | null> {
    const row = await eventRepo().createQueryBuilder('e')
        .select('e."occurredAt"', 'occurredAt')
        .where('e."projectId" = :projectId', { projectId })
        .andWhere('e."contactId" = :contactId', { contactId })
        .andWhere('e."eventType" = :eventType', { eventType })
        .orderBy('e."occurredAt"', 'DESC')
        .limit(1)
        .getRawOne<{ occurredAt: string }>()
    return row ?? null
}

async function findScoringCandidates(limit: number): Promise<ClawdbotMemoryItem[]> {
    // Active behavior patterns whose nextExpectedAt is in the
    // upcoming lookahead window. Composite (projectId, type) index
    // pre-filters; the JSONB ops run on the slice that survives.
    const lookaheadCutoff = new Date(Date.now() + MAX_LOOKAHEAD_DAYS * MS_PER_DAY).toISOString()
    return memoryRepo().createQueryBuilder('m')
        .where('m."type" = :type', { type: MemoryItemType.BEHAVIOR_PATTERN })
        .andWhere('m."status" = :status', { status: MemoryStatus.CONFIRMED })
        .andWhere(`m."metadata" @> :activeMatch::jsonb`, {
            activeMatch: JSON.stringify({ active: true }),
        })
        .andWhere(`(m."metadata"->>'nextExpectedAt') IS NOT NULL`)
        .andWhere(`(m."metadata"->>'nextExpectedAt')::timestamptz > now()`)
        .andWhere(`(m."metadata"->>'nextExpectedAt')::timestamptz <= :cutoff::timestamptz`, {
            cutoff: lookaheadCutoff,
        })
        .orderBy(`(m."metadata"->>'nextExpectedAt')::timestamptz`, 'ASC')
        .limit(limit)
        .getMany()
}

async function claimAtRiskEmissionSlot(params: {
    patternId: string
    expectedAtNow: string
}): Promise<boolean> {
    const sql = `
        UPDATE clawdbot_memory_item
        SET "metadata" = jsonb_set(
                "metadata",
                '{lastAtRiskEmittedFor}',
                to_jsonb($2::text),
                true),
            "lastAccessedAt" = now()
        WHERE id = $1
          AND "type" = 'behavior_pattern'
          AND ("metadata"->>'nextExpectedAt') = $2
          AND ("metadata"->>'lastAtRiskEmittedFor' IS NULL OR ("metadata"->>'lastAtRiskEmittedFor') <> $2)
    `
    const result = await databaseConnection().query(sql, [params.patternId, params.expectedAtNow])
    const affected = Array.isArray(result) ? (result[1] as number | undefined) ?? 0 : 0
    return affected === 1
}

function clamp01(n: number): number {
    if (Number.isNaN(n)) return 0
    if (n < 0) return 0
    if (n > 1) return 1
    return n
}

function bucketHorizon(days: number): string {
    if (days <= 1) return '1d'
    if (days <= 3) return '2-3d'
    if (days <= 5) return '4-5d'
    return 'long'
}
