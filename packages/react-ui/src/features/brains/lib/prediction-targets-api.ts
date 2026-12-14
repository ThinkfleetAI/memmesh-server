import { api } from '@/lib/api';

/**
 * A registered prediction target — the durable, named question a brain answers.
 * `/predict` references it by `targetName`, and calibration is scored against
 * it over time.
 */
export type PredictionTarget = {
  id: string;
  platformId: string;
  projectId: string;
  brainId?: string | null;
  name: string;
  kind: TargetKind;
  eventType?: string | null;
  attributeKey?: string | null;
  /** Serialized `Definition` JSON, or null for a literal event/attribute target. */
  definition?: string | null;
  lookbackDays?: number | null;
  horizonDays?: number | null;
  maxIntervalWidth?: number | null;
  description?: string | null;
  enabled: boolean;
  created: string;
  updated: string;
};

/**
 * The four kinds the engine actually implements. `categorical` appears in the
 * v2 spec but is NOT in the engine's `TARGET_KINDS`, so it is deliberately
 * absent here — offering it would let someone register a target that can never
 * resolve.
 */
export type TargetKind =
  | 'event_occurrence'
  | 'event_time'
  | 'numeric'
  | 'anomaly';

export type DefineTargetRequest = {
  name: string;
  kind: TargetKind;
  eventType?: string;
  attributeKey?: string;
  definition?: string;
  lookbackDays?: number;
  horizonDays?: number;
  maxIntervalWidth?: number;
  description?: string;
  enabled?: boolean;
  brainId?: string;
};

export const predictionTargetsApi = {
  async list(
    projectId: string,
    params?: { brainId?: string; includeDisabled?: boolean },
  ): Promise<{ targets: PredictionTarget[] }> {
    return await api.get<{ targets: PredictionTarget[] }>(
      `/v1/projects/${projectId}/memory-intelligence/targets`,
      params,
    );
  },

  async define(
    projectId: string,
    request: DefineTargetRequest,
  ): Promise<PredictionTarget> {
    return await api.post<PredictionTarget>(
      `/v1/projects/${projectId}/memory-intelligence/targets`,
      request,
    );
  },

  async remove(projectId: string, name: string): Promise<void> {
    return await api.delete<void>(
      `/v1/projects/${projectId}/memory-intelligence/targets/${encodeURIComponent(
        name,
      )}`,
    );
  },
};
