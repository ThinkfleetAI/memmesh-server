import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CreateSecretRequest } from '@activepieces/shared';

import { projectSecretApi } from './secret-api';

export const PROJECT_SECRETS_QUERY_KEY = 'project-secrets';

export const projectSecretHooks = {
  useList: (projectId: string) =>
    useQuery({
      queryKey: [PROJECT_SECRETS_QUERY_KEY, projectId],
      queryFn: () => projectSecretApi.list(projectId),
      enabled: !!projectId,
    }),

  useCreate: (projectId: string) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (body: CreateSecretRequest) =>
        projectSecretApi.create(projectId, body),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [PROJECT_SECRETS_QUERY_KEY, projectId],
        });
      },
    });
  },

  useDelete: (projectId: string) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (secretId: string) =>
        projectSecretApi.delete(projectId, secretId),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [PROJECT_SECRETS_QUERY_KEY, projectId],
        });
      },
    });
  },
};
