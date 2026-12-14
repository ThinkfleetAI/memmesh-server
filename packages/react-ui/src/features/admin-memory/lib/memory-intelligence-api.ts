import { api } from '@/lib/api';

// ─── v2 general prediction surface (/memory-intelligence) ───────────

export type TargetKind = 'event_occurrence' | 'numeric' | 'event_time' | 'anomaly';

export type PredictionTarget = {
  kind: TargetKind;
  eventType?: string;
  attributeKey?: string;
  lookbackDays?: number;
};

/** One pattern-projection (default predict, no target). */
export type PredictedEvent = {
  patternId: string;
  patternKind: string;
  description: string;
  expectedAt: string;
  confidence: number;
  confidenceLower: number;
  confidenceUpper: number;
  windowMinutes: number;
  sourceMemoryIds: string[];
};

/** The calibrated estimate for a declared target. */
export type TargetPrediction = {
  targetKind: string;
  eventType: string;
  // event_occurrence
  probability: number;
  probabilityLower: number;
  probabilityUpper: number;
  // numeric
  value: number;
  valueLower: number;
  valueUpper: number;
  // event_time
  expectedAt: string;
  expectedAtLower: string;
  expectedAtUpper: string;
  daysUntil: number;
  // anomaly
  anomalyScore: number;
  isAnomaly: boolean;
  // common
  abstained: boolean;
  abstentionReason: string;
  explanation: string;
  evidenceMemoryIds: string[];
};

export type PredictResult = {
  subject: { kind: string; externalId: string };
  predictions: PredictedEvent[];
  activePatternCount: number;
  generatedAt: string;
  durationMs: number;
  abstained: boolean;
  abstentionReason: string;
  targetPrediction?: TargetPrediction | null;
};

export type BehaviorRisk = {
  kind: string;
  description: string;
  severity: number;
};

export type BehaviorProfile = {
  subject: { kind: string; externalId: string };
  rfmSegment: string | null;
  recencyScore: number | null;
  frequencyScore: number | null;
  monetaryScore: number | null;
  risks: BehaviorRisk[];
  contributingPatternIds: string[];
  generatedAt: string;
};

export const intelligenceApi = {
  predict(
    projectId: string,
    body: {
      subject: { kind: string; externalId: string };
      horizonDays?: number;
      minConfidence?: number;
      limit?: number;
      target?: PredictionTarget;
    },
  ) {
    return api.post<PredictResult>(
      `/v1/projects/${projectId}/memory-intelligence/predict`,
      body,
    );
  },

  profile(projectId: string, subject: { kind: string; externalId: string }) {
    return api.post<BehaviorProfile>(
      `/v1/projects/${projectId}/memory-intelligence/profile`,
      { subject },
    );
  },
};
