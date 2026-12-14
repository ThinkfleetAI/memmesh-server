import { api } from '@/lib/api';

export type CompliancePackManifest = {
  id: string;
  version: string;
  description: string;
  ownsClasses: string[];
  regulatoryTags: string[];
};

export type ProjectPackEnablement = {
  id: string;
  packId: string;
  enabled: boolean;
  config: Record<string, unknown>;
  enabledByUserId: string | null;
  created: string;
  updated: string;
};

export type UpsertProjectPackRequest = {
  packId: string;
  enabled: boolean;
  config?: Record<string, unknown>;
};

// ─── Subject-level GDPR surface ─────────────────────────────────────────────

export type Subject = {
  kind: string;
  externalId: string;
};

export type SubjectExportResponse = {
  subject: Subject;
  export: unknown;            // engine-provided bundle (memories, patterns, …)
  counts: {
    memories: number;
    patterns: number;
    observations: number;
    events: number;
    alertFires: number;
  };
  generatedAt: string;
  durationMs: number;
};

export type MemoryAuditEvent = {
  id: string;
  created: string;
  actor: string;
  eventType: string;
  query: string | null;
  memoryIds: string[] | null;
  resultCount: number;
  metadata: Record<string, unknown>;
};

export type HardDeleteResponse = {
  subject: Subject;
  memoriesDeleted: number;
  patternsDeleted: number;
  observationsDeleted: number;
  eventsDeleted: number;
  alertFiresDeleted: number;
  dryRun: boolean;
  auditEventId: string | null;
  generatedAt: string;
  durationMs: number;
};

export type ListAuditQuery = {
  subjectKind?: string;
  subjectExternalId?: string;
  actor?: string;
  eventTypes?: string;     // comma-separated
  since?: string;          // ISO-8601
  limit?: number;
};

export const compliancePacksApi = {
  async listInstalled(projectId: string): Promise<CompliancePackManifest[]> {
    return api.get<CompliancePackManifest[]>(
      `/v1/projects/${projectId}/memory-compliance/packs`,
    );
  },

  async listEnabledForProject(projectId: string): Promise<ProjectPackEnablement[]> {
    return api.get<ProjectPackEnablement[]>(
      `/v1/projects/${projectId}/memory-compliance-packs`,
    );
  },

  async upsert(
    projectId: string,
    body: UpsertProjectPackRequest,
  ): Promise<ProjectPackEnablement> {
    return api.post<ProjectPackEnablement>(
      `/v1/projects/${projectId}/memory-compliance-packs`,
      body,
    );
  },

  async remove(projectId: string, packId: string): Promise<void> {
    await api.delete<void>(
      `/v1/projects/${projectId}/memory-compliance-packs/${encodeURIComponent(packId)}`,
    );
  },

  /** GDPR Art. 15 subject-access export. */
  async exportSubject(
    projectId: string,
    subject: Subject,
  ): Promise<SubjectExportResponse> {
    return api.post<SubjectExportResponse>(
      `/v1/projects/${projectId}/memory-compliance/export`,
      { subject },
    );
  },

  /** GDPR Art. 15 audit-trail listing — "who accessed my data". */
  async listAudit(
    projectId: string,
    query: ListAuditQuery,
  ): Promise<MemoryAuditEvent[]> {
    return api.get<MemoryAuditEvent[]>(
      `/v1/projects/${projectId}/memory-compliance/audit`,
      query,
    );
  },

  /** GDPR Art. 17 right-to-erasure. Pass `dryRun: true` to preview counts. */
  async hardDeleteSubject(
    projectId: string,
    body: { subject: Subject; reason: string; dryRun?: boolean },
  ): Promise<HardDeleteResponse> {
    return api.post<HardDeleteResponse>(
      `/v1/projects/${projectId}/memory-compliance/hard-delete`,
      body,
    );
  },
};
