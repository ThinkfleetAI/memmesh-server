import { api } from '@/lib/api';

// ─── Memory alert rules — /memory-alerts ────────────────────────────
// Thin client over the alert-rule CRUD proxy. trigger/filter/notify/
// throttle mirror the engine's JSON shapes (the server serializes them
// over gRPC as opaque JSON strings).

export type AlertTriggerKind =
  | 'engine-event'
  | 'segment-change'
  | 'pattern-emerged';

export type AlertTrigger = {
  kind: AlertTriggerKind | string;
  eventTypes?: string[];
  from?: string;
  to?: string;
  patternKind?: string;
};

export type AlertFilter = {
  subjectKind?: string;
  subjectExternalIdPattern?: string;
  categories?: string[];
  metadataMatch?: Record<string, unknown>;
};

export type AlertNotifyKind = 'webhook' | 'memory-write' | string;

export type AlertNotify = {
  kind: AlertNotifyKind;
  url?: string;
  secret?: string;
  writeAs?: {
    content: string;
    scope?: 'project' | 'platform' | 'user';
  };
};

export type AlertThrottle = {
  maxPerHour?: number;
  cooldownMinutes?: number;
  dedupOn?: 'subject' | 'subject+rule' | 'rule';
};

export type AlertRule = {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  enabled: boolean;
  trigger: AlertTrigger;
  filter: AlertFilter | null;
  notify: AlertNotify[];
  throttle: AlertThrottle | null;
  created: string;
  updated: string;
};

export type AlertFire = {
  id: string;
  alertRuleId: string;
  eventId: string | null;
  dedupeKey: string;
  deliveryResults: unknown;
  firedAt: string;
};

export type CreateAlertRuleRequest = {
  name: string;
  description?: string;
  enabled?: boolean;
  trigger: AlertTrigger;
  filter?: AlertFilter;
  notify: AlertNotify[];
  throttle?: AlertThrottle;
};

export type UpdateAlertRuleRequest = Partial<{
  name: string;
  description: string | null;
  enabled: boolean;
  trigger: AlertTrigger;
  filter: AlertFilter | null;
  notify: AlertNotify[];
  throttle: AlertThrottle | null;
}>;

export const memoryAlertsApi = {
  list(projectId: string): Promise<AlertRule[]> {
    return api.get<AlertRule[]>(`/v1/projects/${projectId}/memory-alerts`);
  },

  create(projectId: string, body: CreateAlertRuleRequest): Promise<AlertRule> {
    return api.post<AlertRule>(`/v1/projects/${projectId}/memory-alerts`, body);
  },

  update(
    projectId: string,
    alertId: string,
    body: UpdateAlertRuleRequest,
  ): Promise<AlertRule> {
    return api.patch<AlertRule>(
      `/v1/projects/${projectId}/memory-alerts/${alertId}`,
      body,
    );
  },

  remove(projectId: string, alertId: string): Promise<Record<string, never>> {
    return api.delete<Record<string, never>>(
      `/v1/projects/${projectId}/memory-alerts/${alertId}`,
    );
  },

  fires(projectId: string, alertId: string): Promise<AlertFire[]> {
    return api.get<AlertFire[]>(
      `/v1/projects/${projectId}/memory-alerts/${alertId}/fires`,
    );
  },
};
