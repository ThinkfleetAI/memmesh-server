import { api } from '@/lib/api';

export type ContextSection =
  | 'profile'
  | 'patterns'
  | 'predictions'
  | 'memories'
  | 'observations';

export type RiskIndicator = {
  kind: string;
  description: string;
  severity: number;
  sourcePatternId: string;
};

export type ContextProfile = {
  rfmSegment: string | null;
  recencyScore: number | null;
  frequencyScore: number | null;
  monetaryScore: number | null;
  topEntity: string | null;
  cadenceSummary: string | null;
  risks: RiskIndicator[];
};

export type ContextPattern = {
  id: string;
  patternKind: string;
  summary: string;
  confidence: number;
  nextExpectedAt: string | null;
};

export type ContextPrediction = {
  patternId: string;
  patternKind: string;
  description: string;
  expectedAt: string;
  confidence: number;
  windowMinutes: number;
  sourceMemoryIds: string[];
};

export type ContextMemoryRow = {
  id: string;
  type: string;
  content: string;
  importance: number;
  created: string;
};

export type ContextObservationRow = {
  id: string;
  content: string;
  proofCount: number;
  sourceMemoryIds: string[];
  created: string;
};

export type ContextBundle = {
  subject: { kind: string; externalId: string };
  profile: ContextProfile | null;
  patterns: ContextPattern[];
  predictions: ContextPrediction[];
  memories: ContextMemoryRow[];
  observations: ContextObservationRow[];
  provenance: {
    memoryIds: string[];
    patternIds: string[];
    observationIds: string[];
  };
  tokensEstimate: number;
  truncated: ContextSection[];
  generatedAt: string;
  durationMs: number;
};

export type BuildContextRequest = {
  subject: { kind: string; externalId: string };
  include?: ContextSection[];
  maxTokens?: number;
  memoryLimit?: number;
  predictionLimit?: number;
};

export const contextApi = {
  async build(
    projectId: string,
    body: BuildContextRequest,
  ): Promise<ContextBundle> {
    return api.post<ContextBundle>(
      `/v1/projects/${projectId}/lattice/context`,
      body,
    );
  },
};

export type UpcomingPrediction = {
  patternId: string;
  subject: { kind: string; externalId: string };
  patternKind: string | null;
  summary: string | null;
  confidence: number | null;
  nextExpectedAt: string;
  lastObservedAt: string | null;
  daysFromNow: number;
  status: 'overdue' | 'upcoming';
};

export type UpcomingPredictionsResponse = {
  predictions: UpcomingPrediction[];
  generatedAt: string;
};

export const predictionsApi = {
  async listUpcoming(
    projectId: string,
    params: { withinDays?: number; overdueDays?: number; limit?: number } = {},
  ): Promise<UpcomingPredictionsResponse> {
    return api.get<UpcomingPredictionsResponse>(
      `/v1/projects/${projectId}/lattice/predictions/upcoming`,
      params,
    );
  },
};
