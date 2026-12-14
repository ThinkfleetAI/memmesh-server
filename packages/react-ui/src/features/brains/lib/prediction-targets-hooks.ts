import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  DefineTargetRequest,
  predictionTargetsApi,
} from './prediction-targets-api';

export const PREDICTION_TARGETS_QUERY_KEY = ['prediction-targets'];

export const predictionTargetsHooks = {
  useList(projectId: string, brainId?: string) {
    return useQuery({
      queryKey: [...PREDICTION_TARGETS_QUERY_KEY, projectId, brainId],
      queryFn: () => predictionTargetsApi.list(projectId, { brainId }),
      enabled: !!projectId,
    });
  },

  useDefine(projectId: string, brainId?: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: DefineTargetRequest) =>
        predictionTargetsApi.define(projectId, request),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [...PREDICTION_TARGETS_QUERY_KEY, projectId, brainId],
        });
      },
    });
  },

  useRemove(projectId: string, brainId?: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (name: string) =>
        predictionTargetsApi.remove(projectId, name),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [...PREDICTION_TARGETS_QUERY_KEY, projectId, brainId],
        });
      },
    });
  },
};
