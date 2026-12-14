import { api } from '@/lib/api';

/**
 * Trigger configurations match the Rust evaluator's discriminated union.
 * Schema is intentionally loose at the TS edge (the engine validates) so
 * trigger shapes can evolve without UI churn.
 */
export type TriggerKind =
  | 'engine-event'
  | 'memory-value'
  | 'segment-change'
  | 'pattern-emerged'
  | 'scheduled';

/** Numeric comparison for a `memory-value` trigger over the typed-attribute layer. */
export type MemoryValueOp =
  | 'in_range'
  | 'out_of_range'
  | 'gte'
  | 'gt'
  | 'lte'
  | 'lt';

export type Trigger = {
  kind: TriggerKind;
  eventTypes?: string[];
  patternKind?: string;
  /** memory-value: the registered attribute to watch (e.g. "credit_score"). */
  attributeKey?: string;
  /** memory-value: comparison operator. Defaults to in_range. */
  op?: MemoryValueOp;
  /** memory-value: lower bound (gte/gt + range ops). */
  min?: number;
  /** memory-value: upper bound (lte/lt + range ops). */
  max?: number;
};

export type TriggerFilter = {
  subjectKind?: string;
  subjectExternalIdPattern?: string;
  categories?: string[];
  metadataMatch?: Record<string, unknown>;
};

export type NotificationChannel =
  | { kind: 'webhook'; url: string; secret?: string }
  | { kind: 'memory'; category?: string };

export type Throttle = {
  /** Cooldown in seconds between fires for the same dedupeKey. */
  cooldownSecs?: number;
};

export type AlertRule = {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  enabled: boolean;
  trigger: Trigger;
  filter: TriggerFilter | null;
  notify: NotificationChannel[];
  throttle: Throttle | null;
  created: string;
  updated: string;
};

export type CreateAlertRuleRequest = {
  name: string;
  description?: string;
  enabled: boolean;
  trigger: Trigger;
  filter?: TriggerFilter;
  notify: NotificationChannel[];
  throttle?: Throttle;
};

export type UpdateAlertRuleRequest = Partial<CreateAlertRuleRequest>;

export type AlertFire = {
  id: string;
  alertRuleId: string;
  eventId: string | null;
  dedupeKey: string;
  deliveryResults: unknown;
  firedAt: string;
};

export const triggersApi = {
  async list(projectId: string): Promise<AlertRule[]> {
    return api.get<AlertRule[]>(`/v1/projects/${projectId}/memory-alerts`);
  },

  async get(projectId: string, alertId: string): Promise<AlertRule> {
    return api.get<AlertRule>(
      `/v1/projects/${projectId}/memory-alerts/${alertId}`,
    );
  },

  async create(
    projectId: string,
    body: CreateAlertRuleRequest,
  ): Promise<AlertRule> {
    return api.post<AlertRule>(`/v1/projects/${projectId}/memory-alerts`, body);
  },

  async update(
    projectId: string,
    alertId: string,
    body: UpdateAlertRuleRequest,
  ): Promise<AlertRule> {
    return api.patch<AlertRule>(
      `/v1/projects/${projectId}/memory-alerts/${alertId}`,
      body,
    );
  },

  async remove(projectId: string, alertId: string): Promise<void> {
    await api.delete<void>(
      `/v1/projects/${projectId}/memory-alerts/${alertId}`,
    );
  },

  async listFires(projectId: string, alertId: string): Promise<AlertFire[]> {
    return api.get<AlertFire[]>(
      `/v1/projects/${projectId}/memory-alerts/${alertId}/fires`,
    );
  },
};
