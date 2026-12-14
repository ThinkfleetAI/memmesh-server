import {
  ClawdbotMemoryItem,
  CreateMemoryItemRequest,
  MemoryFeedbackRating,
  MemoryItemType,
  MemoryPlatformUsageResponse,
  MemoryScope,
  MemorySearchResult,
  MemoryStatus,
  ReviewQueueItem,
  UpdateMemoryItemRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export type MemoryStats = {
  total: number;
  byScope: Record<string, number>;
  byStatus: Record<string, number>;
  pendingReview: number;
  flagged: number;
  // Vector index coverage (semantic-search readiness) + lattice output count.
  withEmbedding: number;
  withoutEmbedding: number;
  patternCount: number;
};

export type MemoryFeedbackItem = {
  id: string;
  memoryId: string;
  responseId: string | null;
  rating: MemoryFeedbackRating;
  comment: string | null;
  createdByUserId: string;
  created: string;
  updated: string;
};

export type CandidateStatus = 'pending' | 'approved' | 'rejected' | 'applied';
export type CandidateVerdict = 'exact' | 'numeric_template_diff' | 'review';

export type ConsolidationCandidate = {
  id: string;
  sourceId: string;
  targetId: string;
  similarity: number;
  verdict: CandidateVerdict;
  reason: string | null;
  sourceText: string | null;
  targetText: string | null;
  status: CandidateStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  appliedAt: string | null;
  created: string;
};

export type ConsolidationCandidatesResponse = {
  candidates: ConsolidationCandidate[];
  counts: Record<string, number>;
};

// ─── Memory event log (engine pollEvents proxy) ──────────────────
// Domain events emitted by the engine as memory changes: ingestion,
// supersession, merges, learned patterns, predictions, alerts. This is the
// live "what's happening in my memory" feed (the Events console surface).
export type MemoryEvent = {
  id: string;
  eventType: string;
  subject: { kind: string; externalId: string } | null;
  severity: string;
  payload: unknown;
  sourceMemoryIds: string[];
  sourcePatternId: string | null;
  emittedByPack: string | null;
  occurredAt: string;
};

export type MemoryEventParams = {
  since?: string;
  limit?: number;
  // Comma-separated event-type filter, passed through to the engine.
  eventTypes?: string;
};

// ─── Bulk memory export ──────────────────────────────────────────
export type MemoryExportStatus = 'queued' | 'running' | 'completed' | 'failed';
export type MemoryExportFormat = 'json' | 'jsonl' | 'csv';

export type MemoryExport = {
  id: string;
  created: string;
  updated: string;
  status: MemoryExportStatus;
  format: MemoryExportFormat;
  filters: Record<string, unknown> | null;
  fileId: string | null;
  memoryCount: number | null;
  sizeBytes: number | null;
  error: string | null;
  completed: string | null;
};

export type CreateExportRequest = {
  format: MemoryExportFormat;
  filters?: Record<string, unknown>;
};

export type MemoryListParams = {
  type?: MemoryItemType;
  scope?: MemoryScope;
  status?: MemoryStatus;
  chatbotId?: string;
  chatIdentityId?: string;
  // Brain division: filter to one brain's content, or only untagged working
  // memory (so a brain's bulk content doesn't flood the Memories view).
  brainId?: string;
  workingMemoryOnly?: boolean;
  // Knowledge-graph facets: narrow to memories carrying an edge with this
  // subject entity and/or this predicate. Only ~a third of memories have edges
  // at all, so these are additive slices, never a default filter.
  subjectId?: string;
  predicate?: string;
  limit?: number;
  offset?: number;
};

/** Subject + predicate breakdown used to build the facet pickers. */
export type MemoryFacets = {
  subjects: { id: string; name: string; type: string; memories: number }[];
  predicates: { predicate: string; memories: number }[];
  memoriesWithEdges: number;
};

export type MemorySearchParams = {
  query: string;
  scope?: MemoryScope;
  status?: MemoryStatus;
  limit?: number;
  offset?: number;
};

export type SubjectInsightRow = {
  kind: string;
  externalId: string;
  memoryCount: number;
  lastSeen: string;
  avgImportance: number;
};

export type SubjectInsights = {
  totalSubjects: number;
  recentlyActive: { count: number; subjects: SubjectInsightRow[] };
  goingQuiet: { count: number; subjects: SubjectInsightRow[] };
  highImportance: { subjects: SubjectInsightRow[] };
};

// ─── The reasoning layer: induction and session learning ─────────────
//
// Both of these WRITE rows that are later injected into a model's context as
// instructions, so both default to a dry run and both land their output as
// PENDING items in the review queue. Nothing here can make a model follow
// anything without a steward confirming it first.

export type InducedProcedureCandidate = {
  goal: string;
  whenToUse: string;
  steps: string[];
  /**
   * The tool each step calls, positionally parallel to `steps`: either empty,
   * or exactly as long as `steps`, with '' where the traces agreed on no tool.
   * A step that names a tool is what makes an induced procedure replayable
   * rather than merely readable, so a dry run has to show it.
   */
  stepTools: string[];
  tools: string[];
  support: number;
  consistency: number;
  sourceTraceIds: string[];
  inductionPrompt: string;
  /** Set only when promoted: the id of the pending procedure written. */
  procedureId: string;
};

export type InduceProceduresResult = {
  procedures: InducedProcedureCandidate[];
  tracesAnalyzed: number;
  generatedAt: string;
  durationMs: number;
  promotedCount: number;
  /**
   * Existing candidates whose evidence was refreshed instead of duplicated.
   * Reported separately from promotedCount because the two mean opposite things:
   * induction re-reads the whole corpus every run, so a run claiming 40
   * promotions has either found forty new methods or minted forty duplicates.
   */
  updatedCount: number;
  promoteFailed: number;
  /** More traces than the read could fetch — treat the run as unfit to promote. */
  truncated: boolean;
};

export type InduceProceduresParams = {
  brainId?: string;
  simThreshold?: number;
  minSupport?: number;
  minConsistency?: number;
  maxSources?: number;
  promote?: boolean;
};

export type SessionTurn = { role: string; content: string };

export type SessionLearningCandidate = {
  type: string;
  content: string;
  metadata?: Record<string, unknown>;
  verdict?: string;
  [key: string]: unknown;
};

export type SessionLearningRejection = {
  reason: string;
  phrase?: string;
  content?: string;
  [key: string]: unknown;
};

export type LearnSessionResult = {
  /** False when AP_MEMORY_SESSION_LEARNING is off — an empty result then means
   * "the feature is disabled", not "the session held nothing". */
  enabled: boolean;
  candidates: SessionLearningCandidate[];
  /** Never silently dropped: a policy that refuses everything looks exactly
   * like a model that proposed nothing. */
  rejected: SessionLearningRejection[];
  persisted: { created?: number; ids?: string[] } | null;
};

export type ProcedurePackSummary = {
  id: string;
  name: string;
  domain: string;
  description: string;
  /** Why this domain suits procedural memory — shown so the pick is informed. */
  whyItFits: string;
  procedureCount: number;
  goals: string[];
};

export type InstallProcedurePacksResult = {
  installed: number;
  /** Already present by goal — a re-install is a no-op, not a duplicate. */
  skipped: number;
  packs: { id: string; installed: number; skipped: number }[];
  unknownPackIds: string[];
};

export const adminMemoryApi = {
  async list(
    projectId: string,
    params: MemoryListParams = {},
  ): Promise<ClawdbotMemoryItem[]> {
    return api.get<ClawdbotMemoryItem[]>(
      `/v1/projects/${projectId}/admin/memory`,
      params,
    );
  },

  /**
   * Distil this project's VERIFIED reasoning traces into candidate procedures.
   * Dry by default — `promote: true` writes each candidate as a PENDING
   * procedure in the review queue.
   */
  async induceProcedures(
    projectId: string,
    body: InduceProceduresParams = {},
  ): Promise<InduceProceduresResult> {
    return api.post<InduceProceduresResult>(
      `/v1/projects/${projectId}/admin/memory/induce-procedures`,
      body,
    );
  },

  /**
   * Read one finished work session for reusable method. The sibling of
   * induceProcedures, and the difference is where the evidence comes from:
   * this reads a single session including the corrections made during it,
   * which is signal no later corpus pass can recover.
   */
  async learnSession(
    projectId: string,
    body: {
      turns: SessionTurn[];
      sessionKey?: string;
      brainId?: string;
      persist?: boolean;
    },
  ): Promise<LearnSessionResult> {
    return api.post<LearnSessionResult>(
      `/v1/projects/${projectId}/admin/memory/learn-session`,
      body,
    );
  },

  /** The starter procedure packs this deployment can install. */
  async listProcedurePacks(
    projectId: string,
  ): Promise<{ packs: ProcedurePackSummary[] }> {
    return api.get<{ packs: ProcedurePackSummary[] }>(
      `/v1/projects/${projectId}/admin/memory/procedure-packs`,
    );
  },

  /**
   * Seed starter procedures. Everything lands PENDING in the review queue —
   * these describe how a job is commonly done, not how it is done here.
   */
  async installProcedurePacks(
    projectId: string,
    body: { packIds: string[]; brainId?: string },
  ): Promise<InstallProcedurePacksResult> {
    return api.post<InstallProcedurePacksResult>(
      `/v1/projects/${projectId}/admin/memory/procedure-packs/install`,
      body,
    );
  },

  async facets(projectId: string, limit = 100): Promise<MemoryFacets> {
    return api.get<MemoryFacets>(
      `/v1/projects/${projectId}/admin/memory/graph/facets`,
      { limit },
    );
  },

  async get(projectId: string, memoryId: string): Promise<ClawdbotMemoryItem> {
    return api.get<ClawdbotMemoryItem>(
      `/v1/projects/${projectId}/admin/memory/${memoryId}`,
    );
  },

  // Per-subject Insights aggregated over the FULL corpus (server-side),
  // replacing the old client-side derive from a 200-memory sample.
  async subjectInsights(projectId: string): Promise<SubjectInsights> {
    return api.get<SubjectInsights>(
      `/v1/projects/${projectId}/admin/memory/insights`,
    );
  },

  async listPlatform(
    projectId: string,
    params: { status?: MemoryStatus; limit?: number; offset?: number } = {},
  ): Promise<ClawdbotMemoryItem[]> {
    return api.get<ClawdbotMemoryItem[]>(
      `/v1/projects/${projectId}/admin/memory/platform`,
      params,
    );
  },

  async listReview(
    projectId: string,
    params: { limit?: number; offset?: number } = {},
  ): Promise<ReviewQueueItem[]> {
    return api.get<ReviewQueueItem[]>(
      `/v1/projects/${projectId}/admin/memory/review`,
      params,
    );
  },

  async getStats(projectId: string): Promise<MemoryStats> {
    return api.get<MemoryStats>(`/v1/projects/${projectId}/admin/memory/stats`);
  },

  // Platform-scoped billing snapshot (plan + meters + entitlements). Not
  // project-scoped — keyed to the caller's platform via the auth principal.
  async getPlatformUsage(): Promise<MemoryPlatformUsageResponse> {
    return api.get<MemoryPlatformUsageResponse>('/v1/memory/platform/usage');
  },

  async create(
    projectId: string,
    request: CreateMemoryItemRequest,
  ): Promise<ClawdbotMemoryItem> {
    return api.post<ClawdbotMemoryItem>(
      `/v1/projects/${projectId}/admin/memory`,
      request,
    );
  },

  async update(
    projectId: string,
    memoryId: string,
    request: UpdateMemoryItemRequest,
  ): Promise<ClawdbotMemoryItem> {
    return api.patch<ClawdbotMemoryItem>(
      `/v1/projects/${projectId}/admin/memory/${memoryId}`,
      request,
    );
  },

  async confirm(
    projectId: string,
    memoryId: string,
    status: MemoryStatus,
  ): Promise<ClawdbotMemoryItem> {
    return api.post<ClawdbotMemoryItem>(
      `/v1/projects/${projectId}/admin/memory/${memoryId}/confirm`,
      { status },
    );
  },

  async promote(
    projectId: string,
    memoryId: string,
    targetScope: MemoryScope,
    targetProjectId?: string,
  ): Promise<ClawdbotMemoryItem> {
    return api.post<ClawdbotMemoryItem>(
      `/v1/projects/${projectId}/admin/memory/${memoryId}/promote`,
      { targetScope, targetProjectId },
    );
  },

  // Real semantic search over the whole corpus — now with `offset`, so callers
  // can page. The memories page used to ignore this entirely and "search" by
  // substring-filtering whichever 50 rows it had already fetched, which meant
  // anything older was unfindable from the UI.
  async search(
    projectId: string,
    params: MemorySearchParams,
  ): Promise<MemorySearchResult[]> {
    return api.post<MemorySearchResult[]>(
      `/v1/projects/${projectId}/admin/memory/search`,
      params,
    );
  },

  async listFeedback(
    projectId: string,
    memoryId: string,
  ): Promise<MemoryFeedbackItem[]> {
    return api.get<MemoryFeedbackItem[]>(
      `/v1/projects/${projectId}/admin/memory/${memoryId}/feedback`,
    );
  },

  async remove(projectId: string, memoryId: string): Promise<void> {
    await api.delete(`/v1/projects/${projectId}/admin/memory/${memoryId}`);
  },

  // Note the distinct `/memory-events` prefix (not `/admin/memory`) — this is
  // the engine event-log proxy, mounted separately server-side.
  async listEvents(
    projectId: string,
    params: MemoryEventParams = {},
  ): Promise<MemoryEvent[]> {
    return api.get<MemoryEvent[]>(
      `/v1/projects/${projectId}/memory-events`,
      params,
    );
  },

  // ─── Bulk memory export (async job) ──────────────────────────────
  async listExports(projectId: string, limit = 50): Promise<MemoryExport[]> {
    return api.get<MemoryExport[]>(`/v1/projects/${projectId}/memory-exports`, {
      limit,
    });
  },

  async createExport(
    projectId: string,
    request: CreateExportRequest,
  ): Promise<MemoryExport> {
    return api.post<MemoryExport>(
      `/v1/projects/${projectId}/memory-exports`,
      request,
    );
  },

  async downloadExport(projectId: string, id: string): Promise<Blob> {
    return api.get<Blob>(
      `/v1/projects/${projectId}/memory-exports/${id}/download`,
      undefined,
      { responseType: 'blob' },
    );
  },

  // ─── Human-in-the-loop consolidation review queue ────────────────
  async listConsolidation(
    projectId: string,
    params: { status?: CandidateStatus; limit?: number; offset?: number } = {},
  ): Promise<ConsolidationCandidatesResponse> {
    return api.get<ConsolidationCandidatesResponse>(
      `/v1/projects/${projectId}/admin/memory/consolidation/candidates`,
      params,
    );
  },

  async approveConsolidation(
    projectId: string,
    ids: string[],
  ): Promise<{ applied: number; skipped: number }> {
    return api.post(
      `/v1/projects/${projectId}/admin/memory/consolidation/candidates/approve`,
      { ids },
    );
  },

  async rejectConsolidation(
    projectId: string,
    ids: string[],
  ): Promise<{ rejected: number }> {
    return api.post(
      `/v1/projects/${projectId}/admin/memory/consolidation/candidates/reject`,
      { ids },
    );
  },
};
