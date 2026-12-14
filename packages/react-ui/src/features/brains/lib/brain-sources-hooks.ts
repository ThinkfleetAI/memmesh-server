import { CreateConnectorSourceRequest } from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { brainSourcesApi } from './brain-sources-api';

export const BRAIN_SOURCES_QUERY_KEY = ['brain-sources'];

export const brainSourcesHooks = {
  useList(projectId: string, brainId: string) {
    return useQuery({
      queryKey: [...BRAIN_SOURCES_QUERY_KEY, projectId, brainId],
      queryFn: () => brainSourcesApi.list(projectId, brainId),
      enabled: !!projectId && !!brainId,
    });
  },

  useCreate(projectId: string, brainId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: CreateConnectorSourceRequest) =>
        brainSourcesApi.create(projectId, brainId, request),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [...BRAIN_SOURCES_QUERY_KEY, projectId, brainId],
        });
      },
    });
  },

  useDelete(projectId: string, brainId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (sourceId: string) =>
        brainSourcesApi.delete(projectId, brainId, sourceId),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [...BRAIN_SOURCES_QUERY_KEY, projectId, brainId],
        });
      },
    });
  },

  useRefresh(projectId: string, brainId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (sourceId: string) =>
        brainSourcesApi.refresh(projectId, brainId, sourceId),
      // A refresh mutates the source row (status, cursor, lastError) as well as
      // ingesting, so the list is refetched rather than patched — the server is
      // the only thing that knows whether the run actually succeeded.
      onSettled: () => {
        queryClient.invalidateQueries({
          queryKey: [...BRAIN_SOURCES_QUERY_KEY, projectId, brainId],
        });
      },
    });
  },
};
