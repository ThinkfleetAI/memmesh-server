import {
  CreateMemoryEdgeRequest,
  CreateMemoryEntityRequest,
  GraphTraversalEdge,
  MemoryEdge,
  MemoryEdgeRevision,
  MemoryEntity,
  MemoryEntityType,
  MemoryScope,
  RetireMemoryEdgeRequest,
  ReviseMemoryEdgeRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export type EntityListParams = {
  type?: MemoryEntityType;
  scope?: MemoryScope;
  search?: string;
  limit?: number;
  offset?: number;
};

export type EntityWithEdges = {
  entity: MemoryEntity | null;
  edges: GraphTraversalEdge[];
};

export type TraverseParams = {
  entityId: string;
  hops?: number;
  predicates?: string[];
  asOf?: string;
  includeLiterals?: boolean;
};

export type PredicateUsage = {
  predicate: string;
  edges: number;
  entityObjects: number;
  literalObjects: number;
};

export type GraphStats = {
  entityCount: number;
  edgeCount: number;
  memoriesWithEdges: number;
  retiredEntities: number;
  retiredEdges: number;
  entitiesByType: Record<string, number>;
  /** Live edges whose object is another entity — the part the canvas draws. */
  entityObjectEdges: number;
  /** Live edges whose object is a literal — real, but not drawable as a node. */
  literalObjectEdges: number;
  /** Live edges a human hand-asserted. */
  manualEdges: number;
  extraction: {
    platformEnabled: boolean;
    projectEnabled: boolean;
  };
};

export type ExtractionToggleResponse = {
  projectId: string;
  extractionEnabledForProject: boolean;
  platformEnabled: boolean;
};

/**
 * Knowledge-Graph admin HTTP surface.
 *
 * Entities, edges, and traversal endpoints expose the typed knowledge graph
 * extracted from memories. "Retire" verbs set `validTo` so the row is kept
 * for historical (`asOf`) queries while being excluded from current views.
 */
export const memoryGraphApi = {
  async listEntities(
    projectId: string,
    params: EntityListParams = {},
  ): Promise<MemoryEntity[]> {
    return api.get<MemoryEntity[]>(
      `/v1/projects/${projectId}/admin/memory/entities`,
      params,
    );
  },

  async createEntity(
    projectId: string,
    request: CreateMemoryEntityRequest,
  ): Promise<MemoryEntity> {
    return api.post<MemoryEntity>(
      `/v1/projects/${projectId}/admin/memory/entities`,
      request,
    );
  },

  async getEntity(
    projectId: string,
    entityId: string,
    params: { asOf?: string; includeLiterals?: boolean } = {},
  ): Promise<EntityWithEdges> {
    return api.get<EntityWithEdges>(
      `/v1/projects/${projectId}/admin/memory/entities/${entityId}`,
      params,
    );
  },

  async retireEntity(
    projectId: string,
    entityId: string,
    at?: string,
  ): Promise<MemoryEntity> {
    return api.post<MemoryEntity>(
      `/v1/projects/${projectId}/admin/memory/entities/${entityId}/retire`,
      { at },
    );
  },

  async createEdge(
    projectId: string,
    request: CreateMemoryEdgeRequest,
  ): Promise<MemoryEdge> {
    return api.post<MemoryEdge>(
      `/v1/projects/${projectId}/admin/memory/edges`,
      request,
    );
  },

  async retireEdge(
    projectId: string,
    edgeId: string,
    request: RetireMemoryEdgeRequest = {},
  ): Promise<MemoryEdge> {
    return api.post<MemoryEdge>(
      `/v1/projects/${projectId}/admin/memory/edges/${edgeId}/retire`,
      request,
    );
  },

  /**
   * Edit a relationship. Server-side this retires the existing edge and
   * creates its successor in one transaction — there is no edge UPDATE, on
   * purpose. See ReviseMemoryEdgeRequest.
   */
  async reviseEdge(
    projectId: string,
    edgeId: string,
    request: ReviseMemoryEdgeRequest,
  ): Promise<{ retired: MemoryEdge; created: MemoryEdge }> {
    return api.post<{ retired: MemoryEdge; created: MemoryEdge }>(
      `/v1/projects/${projectId}/admin/memory/edges/${edgeId}/revise`,
      request,
    );
  },

  async edgeHistory(
    projectId: string,
    edgeId: string,
  ): Promise<MemoryEdgeRevision[]> {
    return api.get<MemoryEdgeRevision[]>(
      `/v1/projects/${projectId}/admin/memory/edges/${edgeId}/history`,
    );
  },

  async listPredicates(
    projectId: string,
    params: { limit?: number } = {},
  ): Promise<PredicateUsage[]> {
    return api.get<PredicateUsage[]>(
      `/v1/projects/${projectId}/admin/memory/graph/predicates`,
      params,
    );
  },

  async traverse(
    projectId: string,
    params: TraverseParams,
  ): Promise<GraphTraversalEdge[]> {
    return api.post<GraphTraversalEdge[]>(
      `/v1/projects/${projectId}/admin/memory/graph/traverse`,
      params,
    );
  },

  async listEdges(
    projectId: string,
    params: {
      asOf?: string;
      limit?: number;
      includeLiterals?: boolean;
      predicates?: string[];
    } = {},
  ): Promise<GraphTraversalEdge[]> {
    return api.get<GraphTraversalEdge[]>(
      `/v1/projects/${projectId}/admin/memory/graph/edges`,
      params,
    );
  },

  async getStats(projectId: string): Promise<GraphStats> {
    return api.get<GraphStats>(
      `/v1/projects/${projectId}/admin/memory/graph/stats`,
    );
  },

  async toggleExtraction(
    projectId: string,
    enabled: boolean,
  ): Promise<ExtractionToggleResponse> {
    return api.post<ExtractionToggleResponse>(
      `/v1/projects/${projectId}/admin/memory/graph/extraction/toggle`,
      { enabled },
    );
  },

  async backfill(
    projectId: string,
    params: { limit?: number; dryRun?: boolean } = {},
  ): Promise<BackfillResult> {
    return api.post<BackfillResult>(
      `/v1/projects/${projectId}/admin/memory/graph/backfill`,
      params,
    );
  },
};

export type BackfillResult = {
  found: number;
  processed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  entitiesCreated: number;
  edgesCreated: number;
  inputTokens: number;
  outputTokens: number;
  sampleMemoryIds: string[];
  remaining: number;
};
