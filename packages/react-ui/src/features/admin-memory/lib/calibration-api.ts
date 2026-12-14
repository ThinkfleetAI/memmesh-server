import { api } from '@/lib/api';

// ─── Calibration — /lattice/calibration ─────────────────────────────
// The engine buckets predictions by their stated confidence and tallies how
// often each band actually came true. A calibrated predictor's realized
// hit-rate tracks the band it claimed ("when we say 80%, it's 80%"). This is
// the read surface behind the reliability diagram — the visible proof that our
// confidence is honest, which black-box predictors can't show.

export type CalibrationBucket = {
  /** Band lower edge, 0..1. */
  lower: number;
  /** Band upper edge, 0..1. */
  upper: number;
  /** Active patterns whose confidence falls in this band. */
  patterns: number;
  /** Scored predictions in this band (hits + misses). */
  predictions: number;
  hits: number;
  misses: number;
  /** hits / predictions — only meaningful when hasData. */
  realizedHitRate: number;
  /** false when nothing in the band has been scored yet. */
  hasData: boolean;
};

export type CalibrationReport = {
  buckets: CalibrationBucket[];
  totalPatterns: number;
  totalPredictions: number;
};

// ─── Calibration TREND — /memory-intelligence/calibration-trend ─────
// The reliability diagram is a snapshot ("are we calibrated now"). This is the
// derivative ("are we getting better"): ECE / Brier per time window, computed
// from the durable prediction ledger (resolved prediction → outcome pairs). The
// visible payoff of the flywheel — watch the error fall as the engine re-fits on
// its own resolved outcomes. Optionally scoped to one brain.

export type CalibrationTrendWindow = {
  /** Inclusive window start (ISO, UTC) — bucketed by resolution time. */
  periodStart: string;
  /** Exclusive window end (ISO, UTC). */
  periodEnd: string;
  /** Scored predictions in the window. */
  n: number;
  /** Expected calibration error, or null when n === 0. */
  ece: number | null;
  /** Brier score, or null when n === 0. */
  brier: number | null;
  /** Mean predicted probability — reads with meanRealized as over/under-confidence. */
  meanPredicted: number | null;
  /** Mean realized outcome (base rate in the window). */
  meanRealized: number | null;
};

export type CalibrationTrendReport = {
  windows: CalibrationTrendWindow[];
  overall: { n: number; ece: number | null; brier: number | null };
  windowDays: number;
  brainId: string | null;
};

export const calibrationApi = {
  get(
    projectId: string,
    params: { bucketCount?: number } = {},
  ): Promise<CalibrationReport> {
    return api.get<CalibrationReport>(
      `/v1/projects/${projectId}/lattice/calibration`,
      params,
    );
  },

  trend(
    projectId: string,
    params: {
      brainId?: string;
      windowDays?: number;
      lookbackDays?: number;
    } = {},
  ): Promise<CalibrationTrendReport> {
    return api.get<CalibrationTrendReport>(
      `/v1/projects/${projectId}/memory-intelligence/calibration-trend`,
      params,
    );
  },
};

/** Midpoint of a bucket's confidence band — the reliability-diagram x value. */
export function bucketMidpoint(b: CalibrationBucket): number {
  return (b.lower + b.upper) / 2;
}

/**
 * Expected Calibration Error over the scored buckets:
 *   ECE = Σ (nₖ/N) · |midpointₖ − realizedHitRateₖ|
 * The headline number — 0 is perfectly calibrated. Returns null when nothing
 * has been scored yet (so the UI can show "not enough data" rather than a fake 0).
 */
export function expectedCalibrationError(
  buckets: CalibrationBucket[],
): number | null {
  const scored = buckets.filter((b) => b.hasData && b.predictions > 0);
  const n = scored.reduce((s, b) => s + b.predictions, 0);
  if (n === 0) return null;
  const ece = scored.reduce(
    (s, b) =>
      s + (b.predictions / n) * Math.abs(bucketMidpoint(b) - b.realizedHitRate),
    0,
  );
  return ece;
}

// ─── Backtest — /memory-intelligence/backtest ───────────────────────
// The panels above READ calibration. This is the only thing that CREATES it.
//
// Conformal needs 19 resolved predictions before it can state a coverage
// guarantee, and a live prediction produces one per horizon — eighteen months
// at a 30-day horizon before a tenant's first calibrated interval. A backtest
// replays the predictor over history the subject already has, leak-free, and
// with `persist` writes the resolved pairs to the ledger. That is what turns
// the trend chart from permanently empty into something that moves.

export type BacktestRequest = {
  subject: { kind: string; externalId: string };
  /** Empty = any activity (the base engagement rate). */
  eventType?: string;
  lookbackDays?: number;
  horizonDays?: number;
  cutPoints?: number;
  bins?: number;
  /** Write the resolved pairs to the ledger. Default false (dry run). */
  persist?: boolean;
  brainId?: string;
};

export type BacktestResult = {
  /** Expected calibration error, 0..1. Lower is better. */
  ece: number;
  brier: number;
  /** Non-abstained predictions that were scored. */
  predictionsMade: number;
  /** Cut points where the predictor abstained for want of signal. */
  abstentions: number;
  cutPointsEvaluated: number;
  /** predictionsMade / cutPoints — a high ECE on 3 predictions means much
   *  less than a high ECE on 300, so this is read alongside it, never alone. */
  coverage: number;
  /** With persist: rows written. Upserted, so a re-run reports the same count
   *  rather than doubling the calibration set. */
  persisted: number;
  /** Non-empty when the run was refused — e.g. history shorter than the
   *  horizon, or too short to fit two independent cut points. Not an error:
   *  the honest alternative to a confident number from one sample. */
  refusalReason: string;
  durationMs: string | number;
};

export type MatchedProcedure = {
  memoryId: string;
  goal: string;
  whenToUse: string;
  score: number;
  /** Trigger-only score. A match with score but no triggerScore cleared the
   *  bar on goal/steps alone, which is weaker and shown as such. */
  triggerScore: number;
  reason: string;
  content: string;
};

export type MatchProceduresResult = {
  /** Empty when nothing applies — expected, not a failure. */
  procedures: MatchedProcedure[];
  /** Zero means the project has no matchable procedures at all, which is a
   *  different situation from "none applied" and worth telling apart. */
  candidatesConsidered: number;
  /** True when the library was larger than the engine could read in one pass.
   *  An empty result is then INCONCLUSIVE, not a finding — the procedure that
   *  would have fired may never have been examined. */
  truncated?: boolean;
  durationMs: string | number;
};

export const predictionOpsApi = {
  backtest(projectId: string, body: BacktestRequest): Promise<BacktestResult> {
    return api.post<BacktestResult>(
      `/v1/projects/${projectId}/memory-intelligence/backtest`,
      body,
    );
  },
  matchProcedures(
    projectId: string,
    body: { task: string; minScore?: number; maxMatches?: number },
  ): Promise<MatchProceduresResult> {
    return api.post<MatchProceduresResult>(
      `/v1/projects/${projectId}/memory-intelligence/procedures/match`,
      body,
    );
  },
  whatIf(projectId: string, body: WhatIfRequest): Promise<WhatIfResult> {
    return api.post<WhatIfResult>(
      `/v1/projects/${projectId}/memory-intelligence/what-if`,
      body,
    );
  },
};

// ─── What-if — /memory-intelligence/what-if ─────────────────────────
// Counterfactual: re-run the SAME estimator over a history with hypothesized
// events spliced in, and diff the arms. Nothing is persisted.
//
// The `verdict` string is the primary output, NOT the delta. It carries an
// associational-not-causal caveat that must survive to the screen: a base-rate
// estimator will happily report that hypothesizing three more purchases raises
// P(purchase), which is arithmetic rather than evidence that causing them would
// help.

export type WhatIfTargetPrediction = {
  probability: number;
  probabilityLower: number;
  probabilityUpper: number;
  abstained: boolean;
  abstentionReason: string;
  explanation: string;
};

export type WhatIfResult = {
  baseline?: WhatIfTargetPrediction;
  counterfactual?: WhatIfTargetPrediction;
  /** counterfactual − baseline. Meaningless unless `usable`. */
  delta: number;
  /** False when either arm abstained — there is then nothing to compare. */
  usable: boolean;
  /** True only when the two intervals do NOT overlap. False is the COMMON case
   *  and is not a failure: it means the move is within the noise of the two
   *  estimates and must not be reported as an expected change. */
  distinguishable: boolean;
  /** Plain-language reading, including the associational caveat. */
  verdict: string;
  hypotheticalEvents: number;
  durationMs: string | number;
};

export type WhatIfRequest = {
  subject: { kind: string; externalId: string };
  targetEventType: string;
  interventionEventType: string;
  /** One entry per hypothesized occurrence, in days before now. */
  interventionDaysAgo: number[];
  horizonDays?: number;
  lookbackDays?: number;
};
