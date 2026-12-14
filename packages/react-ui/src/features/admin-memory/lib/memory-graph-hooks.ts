import {
  CreateMemoryEdgeRequest,
  CreateMemoryEntityRequest,
  RetireMemoryEdgeRequest,
  ReviseMemoryEdgeRequest,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  EntityListParams,
  memoryGraphApi,
  TraverseParams,
} from './memory-graph-api';

export const ENTITIES_QUERY_KEY = ['memory-entities'];
export const ENTITY_DETAIL_QUERY_KEY = ['memory-entity'];
export const GRAPH_TRAVERSE_QUERY_KEY = ['memory-graph-traverse'];
export const GRAPH_EDGES_QUERY_KEY = ['memory-graph-edges'];
export const GRAPH_STATS_QUERY_KEY = ['memory-graph-stats'];
export const EDGE_HISTORY_QUERY_KEY = ['memory-edge-history'];
export const GRAPH_PREDICATES_QUERY_KEY = ['memory-graph-predicates'];

/**
 * Every read that could be stale after a graph write. A revision touches two
 * rows and moves an edge between the "current" and "historical" sets, so a
 * partial invalidation here shows the operator a graph that disagrees with
 * itself — listed once, used by every mutation below.
 */
const GRAPH_WRITE_INVALIDATIONS = [
  ENTITIES_QUERY_KEY,
  ENTITY_DETAIL_QUERY_KEY,
  GRAPH_TRAVERSE_QUERY_KEY,
  GRAPH_EDGES_QUERY_KEY,
  GRAPH_STATS_QUERY_KEY,
  EDGE_HISTORY_QUERY_KEY,
  GRAPH_PREDICATES_QUERY_KEY,
];

export const memoryGraphHooks = {
  useListEntities(projectId: string, params: EntityListParams = {}) {
    return useQuery({
      queryKey: [...ENTITIES_QUERY_KEY, projectId, params],
      queryFn: () => memoryGraphApi.listEntities(projectId, params),
      enabled: !!projectId,
    });
  },

  useEntity(
    projectId: string,
    entityId: string | null,
    params: { asOf?: string; includeLiterals?: boolean } = {},
  ) {
    return useQuery({
      queryKey: [...ENTITY_DETAIL_QUERY_KEY, projectId, entityId, params],
      queryFn: () => memoryGraphApi.getEntity(projectId, entityId!, params),
      enabled: !!projectId && !!entityId,
    });
  },

  useTraverse(projectId: string, params: TraverseParams | null) {
    return useQuery({
      queryKey: [...GRAPH_TRAVERSE_QUERY_KEY, projectId, params],
      queryFn: () => memoryGraphApi.traverse(projectId, params!),
      enabled: !!projectId && !!params?.entityId,
    });
  },

  useListEdges(
    projectId: string,
    params: {
      asOf?: string;
      limit?: number;
      includeLiterals?: boolean;
      predicates?: string[];
    } = {},
  ) {
    return useQuery({
      queryKey: [...GRAPH_EDGES_QUERY_KEY, projectId, params],
      queryFn: () => memoryGraphApi.listEdges(projectId, params),
      enabled: !!projectId,
    });
  },

  useEdgeHistory(projectId: string, edgeId: string | null) {
    return useQuery({
      queryKey: [...EDGE_HISTORY_QUERY_KEY, projectId, edgeId],
      queryFn: () => memoryGraphApi.edgeHistory(projectId, edgeId!),
      enabled: !!projectId && !!edgeId,
    });
  },

  usePredicates(projectId: string) {
    return useQuery({
      queryKey: [...GRAPH_PREDICATES_QUERY_KEY, projectId],
      queryFn: () => memoryGraphApi.listPredicates(projectId, { limit: 500 }),
      enabled: !!projectId,
      staleTime: 60_000,
    });
  },

  useCreateEntity(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (request: CreateMemoryEntityRequest) =>
        memoryGraphApi.createEntity(projectId, request),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ENTITIES_QUERY_KEY });
      },
    });
  },

  useCreateEdge(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (request: CreateMemoryEdgeRequest) =>
        memoryGraphApi.createEdge(projectId, request),
      onSuccess: () => {
        for (const key of GRAPH_WRITE_INVALIDATIONS) {
          qc.invalidateQueries({ queryKey: key });
        }
      },
    });
  },

  useRetireEntity(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: ({ entityId, at }: { entityId: string; at?: string }) =>
        memoryGraphApi.retireEntity(projectId, entityId, at),
      onSuccess: () => {
        for (const key of GRAPH_WRITE_INVALIDATIONS) {
          qc.invalidateQueries({ queryKey: key });
        }
      },
    });
  },

  useRetireEdge(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: ({
        edgeId,
        ...request
      }: RetireMemoryEdgeRequest & { edgeId: string }) =>
        memoryGraphApi.retireEdge(projectId, edgeId, request),
      onSuccess: () => {
        for (const key of GRAPH_WRITE_INVALIDATIONS) {
          qc.invalidateQueries({ queryKey: key });
        }
      },
    });
  },

  /** Edit a relationship — retire + re-assert, atomically, server-side. */
  useReviseEdge(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: ({
        edgeId,
        ...request
      }: ReviseMemoryEdgeRequest & { edgeId: string }) =>
        memoryGraphApi.reviseEdge(projectId, edgeId, request),
      onSuccess: () => {
        for (const key of GRAPH_WRITE_INVALIDATIONS) {
          qc.invalidateQueries({ queryKey: key });
        }
      },
    });
  },

  useStats(projectId: string) {
    return useQuery({
      queryKey: [...GRAPH_STATS_QUERY_KEY, projectId],
      queryFn: () => memoryGraphApi.getStats(projectId),
      enabled: !!projectId,
      staleTime: 15_000,
    });
  },

  useToggleExtraction(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (enabled: boolean) =>
        memoryGraphApi.toggleExtraction(projectId, enabled),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: GRAPH_STATS_QUERY_KEY });
      },
    });
  },

  useBackfill(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (params: { limit?: number; dryRun?: boolean }) =>
        memoryGraphApi.backfill(projectId, params),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ENTITIES_QUERY_KEY });
        qc.invalidateQueries({ queryKey: GRAPH_STATS_QUERY_KEY });
      },
    });
  },
};
