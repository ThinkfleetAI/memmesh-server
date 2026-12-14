import {
  CreateMemoryItemRequest,
  MemoryScope,
  MemoryStatus,
  UpdateMemoryItemRequest,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminMemoryApi,
  CandidateStatus,
  CreateExportRequest,
  MemoryEventParams,
  MemoryListParams,
  MemorySearchParams,
} from './admin-memory-api';

export const ADMIN_MEMORY_QUERY_KEY = ['admin-memory'];
export const MEMORY_EVENTS_QUERY_KEY = ['memory-events'];
export const MEMORY_EXPORTS_QUERY_KEY = ['memory-exports'];
export const MEMORY_SEARCH_QUERY_KEY = ['admin-memory-search'];
export const MEMORY_STATS_QUERY_KEY = ['memory-stats'];
export const MEMORY_REVIEW_QUERY_KEY = ['memory-review'];
export const MEMORY_CONSOLIDATION_QUERY_KEY = ['memory-consolidation'];
export const MEMORY_PLATFORM_USAGE_QUERY_KEY = ['memory-platform-usage'];

export const adminMemoryHooks = {
  useList(projectId: string, params: MemoryListParams = {}) {
    return useQuery({
      queryKey: [...ADMIN_MEMORY_QUERY_KEY, projectId, params],
      queryFn: () => adminMemoryApi.list(projectId, params),
      enabled: !!projectId,
    });
  },

  // Subject/predicate facets for the memories list. Long stale time: this is a
  // GROUP BY over the whole KG and the counts barely move between page views.
  useFacets(projectId: string) {
    return useQuery({
      queryKey: [...ADMIN_MEMORY_QUERY_KEY, projectId, 'facets'],
      queryFn: () => adminMemoryApi.facets(projectId),
      enabled: !!projectId,
      staleTime: 5 * 60 * 1000,
    });
  },

  // Semantic search across the whole corpus. Disabled on an empty query so the
  // page falls back to the plain (paged) list rather than firing a no-op search.
  useSearch(projectId: string, params: MemorySearchParams) {
    return useQuery({
      queryKey: [...MEMORY_SEARCH_QUERY_KEY, projectId, params],
      queryFn: () => adminMemoryApi.search(projectId, params),
      enabled: !!projectId && params.query.trim().length > 0,
    });
  },

  useReviewQueue(
    projectId: string,
    params: { limit?: number; offset?: number } = {},
  ) {
    return useQuery({
      queryKey: [...MEMORY_REVIEW_QUERY_KEY, projectId, params],
      queryFn: () => adminMemoryApi.listReview(projectId, params),
      enabled: !!projectId,
    });
  },

  // Human-in-the-loop consolidation review queue.
  useConsolidationCandidates(
    projectId: string,
    params: { status?: CandidateStatus; limit?: number; offset?: number } = {},
  ) {
    return useQuery({
      queryKey: [...MEMORY_CONSOLIDATION_QUERY_KEY, projectId, params],
      queryFn: () => adminMemoryApi.listConsolidation(projectId, params),
      enabled: !!projectId,
    });
  },

  useApproveConsolidation(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (ids: string[]) =>
        adminMemoryApi.approveConsolidation(projectId, ids),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: MEMORY_CONSOLIDATION_QUERY_KEY });
        qc.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_STATS_QUERY_KEY });
      },
    });
  },

  useRejectConsolidation(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (ids: string[]) =>
        adminMemoryApi.rejectConsolidation(projectId, ids),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: MEMORY_CONSOLIDATION_QUERY_KEY });
      },
    });
  },

  // Live memory event feed. Polls every 15s so the console stays current
  // without a manual refresh.
  useEvents(projectId: string, params: MemoryEventParams = {}) {
    return useQuery({
      queryKey: [...MEMORY_EVENTS_QUERY_KEY, projectId, params],
      queryFn: () => adminMemoryApi.listEvents(projectId, params),
      enabled: !!projectId,
      refetchInterval: 15_000,
    });
  },

  // Export jobs list. Polls every 5s while any export is still running so the
  // row flips to "completed" (with a download link) on its own.
  useExports(projectId: string) {
    return useQuery({
      queryKey: [...MEMORY_EXPORTS_QUERY_KEY, projectId],
      queryFn: () => adminMemoryApi.listExports(projectId),
      enabled: !!projectId,
      refetchInterval: (query) => {
        const rows = query.state.data ?? [];
        const active = rows.some(
          (r) => r.status === 'queued' || r.status === 'running',
        );
        return active ? 5_000 : false;
      },
    });
  },

  useCreateExport(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (request: CreateExportRequest) =>
        adminMemoryApi.createExport(projectId, request),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: MEMORY_EXPORTS_QUERY_KEY });
      },
    });
  },

  useStats(projectId: string) {
    return useQuery({
      queryKey: [...MEMORY_STATS_QUERY_KEY, projectId],
      queryFn: () => adminMemoryApi.getStats(projectId),
      enabled: !!projectId,
      staleTime: 30_000,
    });
  },

  usePlatformUsage() {
    return useQuery({
      queryKey: MEMORY_PLATFORM_USAGE_QUERY_KEY,
      queryFn: () => adminMemoryApi.getPlatformUsage(),
      staleTime: 30_000,
    });
  },

  useFeedback(projectId: string, memoryId: string) {
    return useQuery({
      queryKey: ['memory-feedback', memoryId],
      queryFn: () => adminMemoryApi.listFeedback(projectId, memoryId),
      enabled: !!projectId && !!memoryId,
    });
  },

  useCreate(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (request: CreateMemoryItemRequest) =>
        adminMemoryApi.create(projectId, request),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_STATS_QUERY_KEY });
      },
    });
  },

  useUpdate(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (params: {
        memoryId: string;
        request: UpdateMemoryItemRequest;
      }) => adminMemoryApi.update(projectId, params.memoryId, params.request),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_REVIEW_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_STATS_QUERY_KEY });
      },
    });
  },

  useConfirm(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (params: { memoryId: string; status: MemoryStatus }) =>
        adminMemoryApi.confirm(projectId, params.memoryId, params.status),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_REVIEW_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_STATS_QUERY_KEY });
      },
    });
  },

  usePromote(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (params: {
        memoryId: string;
        targetScope: MemoryScope;
        targetProjectId?: string;
      }) =>
        adminMemoryApi.promote(
          projectId,
          params.memoryId,
          params.targetScope,
          params.targetProjectId,
        ),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_STATS_QUERY_KEY });
      },
    });
  },

  useDelete(projectId: string) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (memoryId: string) =>
        adminMemoryApi.remove(projectId, memoryId),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_REVIEW_QUERY_KEY });
        qc.invalidateQueries({ queryKey: MEMORY_STATS_QUERY_KEY });
      },
    });
  },
};
