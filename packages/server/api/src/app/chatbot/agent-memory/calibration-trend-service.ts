import { databaseConnection } from '../../database/database-connection'

/**
 * Calibration TREND — the visible proof that the prediction flywheel is
 * working: expected calibration error (ECE) falling over time as resolved
 * (prediction → outcome) pairs accumulate and the engine re-fits (outcome_loop
 * + isotonic recalibration).
 *
 * The reliability diagram (calibration-panel) is a SNAPSHOT — "are we calibrated
 * right now". This is the DERIVATIVE — "are we getting better". It reads the
 * durable ledger (memory_prediction), the proprietary compounding asset: real
 * predictions this deployment made on its own domain, each stamped with a
 * realized outcome once its horizon elapsed. No competitor can back-fill it, and
 * a black-box predictor can't show it at all.
 *
 * Only RESOLVED, non-abstained, probabilistic rows are scoreable — an abstention
 * is honest silence, not a calibration data point, so it is excluded (matching
 * the snapshot's exclusion of unscored bands).
 */

/** One (predicted probability, realized 0/1) pair — the unit of calibration. */
export type OutcomePair = { p: number, o: number }

/**
 * Expected Calibration Error over equal-width probability bins:
 *   ECE = Σ (nₖ/N) · |mean_predictedₖ − mean_realizedₖ|
 * 0 is perfectly calibrated. Mirrors the UI's expectedCalibrationError but binned
 * on the pairs directly (the ledger has raw probabilities, not pre-made bands).
 * Returns null for an empty set so callers show "not enough data", never a fake 0.
 */
export function expectedCalibrationError(pairs: OutcomePair[], binCount = 10): number | null {
    if (pairs.length === 0) return null
    // bin index 0..binCount-1; p===1 lands in the last bin (not an empty overflow bin).
    const bins: OutcomePair[][] = Array.from({ length: binCount }, () => [])
    for (const pair of pairs) {
        const clamped = Math.min(Math.max(pair.p, 0), 1)
        const idx = Math.min(binCount - 1, Math.floor(clamped * binCount))
        bins[idx].push(pair)
    }
    const n = pairs.length
    let ece = 0
    for (const bin of bins) {
        if (bin.length === 0) continue
        const meanP = bin.reduce((s, x) => s + x.p, 0) / bin.length
        const meanO = bin.reduce((s, x) => s + x.o, 0) / bin.length
        ece += (bin.length / n) * Math.abs(meanP - meanO)
    }
    return ece
}

/**
 * Brier score — mean squared error of the probabilities:
 *   Brier = (1/N) · Σ (pₖ − oₖ)²
 * A strictly proper score (rewards honest probabilities); 0 is perfect, 0.25 is
 * a coin flip at p=0.5. Complements ECE — ECE can hide over/under-confidence that
 * cancels across bins; Brier can't. Null on an empty set.
 */
export function brierScore(pairs: OutcomePair[]): number | null {
    if (pairs.length === 0) return null
    return pairs.reduce((s, x) => s + (x.p - x.o) ** 2, 0) / pairs.length
}

/** One time window's worth of scored predictions. */
export type CalibrationTrendWindow = {
    /** Inclusive window start (ISO, UTC) — bucketed by resolution time. */
    periodStart: string
    /** Exclusive window end (ISO, UTC). */
    periodEnd: string
    /** Scored (resolved, non-abstained, probabilistic) predictions in the window. */
    n: number
    /** Expected calibration error, or null when n === 0. */
    ece: number | null
    /** Brier score, or null when n === 0. */
    brier: number | null
    /** Mean predicted probability — reads with meanRealized as over/under-confidence. */
    meanPredicted: number | null
    /** Mean realized outcome (base rate in the window). */
    meanRealized: number | null
}

export type CalibrationTrendReport = {
    windows: CalibrationTrendWindow[]
    /** ECE/Brier/n over ALL windows combined — the headline. */
    overall: { n: number, ece: number | null, brier: number | null }
    /** Window size actually used (days). */
    windowDays: number
    /** brainId this was scoped to, or null for project-wide. */
    brainId: string | null
}

type LedgerRow = { resolvedAt: string | Date, predictedProbability: number, realizedOutcome: boolean }

/** Floor a timestamp to the start of its window, in whole-day steps from an epoch
 *  anchor, so buckets are stable and aligned regardless of when the query runs. */
function windowStart(ts: number, windowMs: number): number {
    return Math.floor(ts / windowMs) * windowMs
}

/**
 * Build the calibration trend for a project (optionally one brain) over the last
 * `lookbackDays`, bucketed into `windowDays`-wide windows by resolution time.
 * Pure aggregation lives in the exported helpers; this only fetches + groups.
 */
export async function calibrationTrend(
    projectId: string,
    opts: { brainId?: string, windowDays?: number, lookbackDays?: number } = {},
): Promise<CalibrationTrendReport> {
    const windowDays = Math.min(Math.max(opts.windowDays ?? 7, 1), 90)
    const lookbackDays = Math.min(Math.max(opts.lookbackDays ?? 180, windowDays), 3650)
    const brainId = opts.brainId ?? null

    const params: unknown[] = [projectId, `${lookbackDays} days`]
    let brainFilter = ''
    if (brainId !== null) {
        params.push(brainId)
        brainFilter = 'AND "brainId" = $3'
    }
    // Only scoreable rows: resolved, not abstained, real probability + outcome.
    const rows: LedgerRow[] = await databaseConnection().query(
        `SELECT "resolvedAt", "predictedProbability", "realizedOutcome"
           FROM "memory_prediction"
          WHERE "projectId" = $1
            AND "resolvedAt" IS NOT NULL
            AND "resolvedAt" >= now() - $2::interval
            AND "abstained" = false
            AND "predictedProbability" IS NOT NULL
            AND "realizedOutcome" IS NOT NULL
            ${brainFilter}
          ORDER BY "resolvedAt" ASC
          LIMIT 100000`,
        params,
    )

    const windowMs = windowDays * 24 * 60 * 60 * 1000
    const buckets = new Map<number, OutcomePair[]>()
    const all: OutcomePair[] = []
    for (const r of rows) {
        const p = Number(r.predictedProbability)
        const o = r.realizedOutcome ? 1 : 0
        if (!Number.isFinite(p)) continue
        const ts = new Date(r.resolvedAt).getTime()
        if (!Number.isFinite(ts)) continue
        const start = windowStart(ts, windowMs)
        const pair = { p, o }
        const arr = buckets.get(start)
        if (arr) arr.push(pair)
        else buckets.set(start, [pair])
        all.push(pair)
    }

    const windows: CalibrationTrendWindow[] = [...buckets.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([start, pairs]) => {
            const meanP = pairs.reduce((s, x) => s + x.p, 0) / pairs.length
            const meanO = pairs.reduce((s, x) => s + x.o, 0) / pairs.length
            return {
                periodStart: new Date(start).toISOString(),
                periodEnd: new Date(start + windowMs).toISOString(),
                n: pairs.length,
                ece: expectedCalibrationError(pairs),
                brier: brierScore(pairs),
                meanPredicted: meanP,
                meanRealized: meanO,
            }
        })

    return {
        windows,
        overall: { n: all.length, ece: expectedCalibrationError(all), brier: brierScore(all) },
        windowDays,
        brainId,
    }
}
