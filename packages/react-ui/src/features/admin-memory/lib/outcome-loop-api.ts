import { api } from '@/lib/api';

// ─── Outcome loop (closed-loop learning) — /lattice ─────────────────
// The engine records decisions (choices informed by patterns/predictions)
// and their realized outcomes, then folds each outcome back into the
// online-calibrated confidence of the patterns that informed it. These
// read surfaces power the "what worked" dashboard.

export type EffectivenessGroupBy =
  | 'action_type'
  | 'decision_type'
  | 'policy'
  | 'pattern_kind';

export type EffectivenessRow = {
  /** The grouped value (e.g. the action_type or policy name). */
  groupKey: string;
  /** Support — how many outcomes rolled into this row. */
  n: number;
  /** Fraction of outcomes with result=success, 0..1. */
  successRate: number;
  /** Mean reward across the group. */
  avgReward: number;
  /** Engine confidence in the roll-up, 0..1. */
  confidence: number;
};

export type EffectivenessResponse = {
  rows: EffectivenessRow[];
};

export type OutcomeRow = {
  outcomeId: string;
  decisionId: string;
  subject: { kind: string; externalId: string } | null;
  decisionType: string;
  actionType: string;
  outcomeType: string;
  /** 'success' | 'failure' | 'partial' | free-form engine string. */
  result: string;
  reward: number;
  occurredAt: string;
  realizedAt: string;
};

export type OutcomesResponse = {
  outcomes: OutcomeRow[];
};

export const outcomeLoopApi = {
  effectiveness(
    projectId: string,
    params: { groupBy?: EffectivenessGroupBy; minSupport?: number } = {},
  ): Promise<EffectivenessResponse> {
    return api.get<EffectivenessResponse>(
      `/v1/projects/${projectId}/lattice/effectiveness`,
      params,
    );
  },

  outcomes(
    projectId: string,
    params: {
      subjectKind?: string;
      subjectExternalId?: string;
      decisionType?: string;
      actionType?: string;
      limit?: number;
    } = {},
  ): Promise<OutcomesResponse> {
    return api.get<OutcomesResponse>(
      `/v1/projects/${projectId}/lattice/outcomes`,
      params,
    );
  },
};
