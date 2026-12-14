import {
  Brain,
  CreateBrainRequest,
  ListBrainsRequest,
  UpdateBrainRequest,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { brainsApi } from './brains-api';

export const BRAINS_QUERY_KEY = ['brains'];

export const brainsHooks = {
  useList(projectId: string, request?: ListBrainsRequest) {
    return useQuery({
      queryKey: [...BRAINS_QUERY_KEY, projectId, request],
      queryFn: () => brainsApi.list(projectId, request),
      enabled: !!projectId,
    });
  },

  useBrain(projectId: string, brainId: string) {
    return useQuery({
      queryKey: [...BRAINS_QUERY_KEY, projectId, brainId],
      queryFn: () => brainsApi.get(projectId, brainId),
      enabled: !!projectId && !!brainId,
    });
  },

  useCapabilities(projectId: string) {
    return useQuery({
      queryKey: [...BRAINS_QUERY_KEY, 'capabilities', projectId],
      queryFn: () => brainsApi.listCapabilities(projectId),
      enabled: !!projectId,
    });
  },

  useCreate(projectId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: CreateBrainRequest) =>
        brainsApi.create(projectId, request),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [...BRAINS_QUERY_KEY, projectId],
        });
      },
    });
  },

  useUpdate(projectId: string, brainId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: UpdateBrainRequest) =>
        brainsApi.update(projectId, brainId, request),
      onSuccess: (data: Brain) => {
        queryClient.setQueryData(
          [...BRAINS_QUERY_KEY, projectId, brainId],
          data,
        );
        queryClient.invalidateQueries({
          queryKey: [...BRAINS_QUERY_KEY, projectId],
        });
      },
    });
  },

  useDelete(projectId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (brainId: string) => brainsApi.delete(projectId, brainId),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [...BRAINS_QUERY_KEY, projectId],
        });
      },
    });
  },
};
