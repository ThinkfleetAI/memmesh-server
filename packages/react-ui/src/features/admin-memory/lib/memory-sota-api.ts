import { ClawdbotMemoryItem } from '@activepieces/shared';

import { api } from '@/lib/api';

/**
 * Client for the engine's SOTA memory endpoints:
 *  - reflect          → synthesize higher-order "insight" memories
 *  - prefetchRelated  → spreading-activation prefetch over the KG
 *  - queryGraph       → point-in-time knowledge-graph reads (asOf)
 *
 * All paths are project-scoped and forwarded to the Rust engine by the
 * Fastify shell. Auth + projectId handled by the shared `api` wrapper.
 */

/** A synthesized insight with provenance back to the memories it draws on. */
export type SynthesizedInsight = {
  /** Saved insight memory id (empty when dryRun). */
  id: string;
  content: string;
  /** Ids of the source memories that support this insight. */
  sourceIds: string[];
  confidence: number;
};

export type ReflectResult = {
  insights: SynthesizedInsight[];
  sourcesConsidered: number;
  dryRun: boolean;
};

export type ReflectParams = {
  /** Subject to reflect on (narrows the corpus). */
  userId?: string;
  maxSources?: number;
  maxInsights?: number;
  /** Preview only — synthesize + return, but don't persist. */
  dryRun?: boolean;
};

/** One edge of the temporal knowledge graph. */
export type GraphEdge = {
  id: string;
  subjectId: string;
  predicate: string;
  objectId: string | null;
  objectLiteral: string | null;
  weight: number;
  validFrom: string;
  /** Null = still current. */
  validTo: string | null;
};

export type QueryGraphParams = {
  subjectId?: string;
  predicate?: string;
  /** RFC3339 instant for a point-in-time view. Omit for the current graph. */
  asOf?: string;
  limit?: number;
};

export const memorySotaApi = {
  /**
   * Reflection / insight synthesis. `dryRun: true` previews without
   * persisting — ideal for a "generate insights" button that lets the user
   * review before saving.
   */
  async reflect(projectId: string, params: ReflectParams = {}): Promise<ReflectResult> {
    return api.post<ReflectResult>(
      `/v1/projects/${projectId}/admin/memory/reflect`,
      params,
    );
  },

  /**
   * Predictive prefetch — the memories most likely needed next, linked to the
   * same graph entities as the seeds, ranked by association.
   */
  async prefetchRelated(
    projectId: string,
    params: { seedMemoryIds: string[]; limit?: number },
  ): Promise<ClawdbotMemoryItem[]> {
    return api.post<ClawdbotMemoryItem[]>(
      `/v1/projects/${projectId}/admin/memory/prefetch-related`,
      params,
    );
  },

  /**
   * Point-in-time knowledge-graph query. Pass `asOf` to see the graph as it
   * was believed at an instant; omit for the current graph.
   */
  async queryGraph(projectId: string, params: QueryGraphParams = {}): Promise<GraphEdge[]> {
    const res = await api.post<{ edges: GraphEdge[] }>(
      `/v1/projects/${projectId}/lattice/graph/query`,
      params,
    );
    return res.edges;
  },
};
