import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  CreateApiKeyRequest,
  UpdateApiKeyRequest,
} from '@activepieces/shared';

import { projectApiKeyApi } from './api-key-api';

export const PROJECT_API_KEYS_QUERY_KEY = 'project-api-keys';
export const PROJECT_API_KEY_SCOPES_QUERY_KEY = 'project-api-key-scopes';

export const projectApiKeyHooks = {
  useList: (projectId: string) =>
    useQuery({
      queryKey: [PROJECT_API_KEYS_QUERY_KEY, projectId],
      queryFn: () => projectApiKeyApi.list(projectId),
      enabled: !!projectId,
    }),

  useAvailableScopes: (projectId: string) =>
    useQuery({
      queryKey: [PROJECT_API_KEY_SCOPES_QUERY_KEY, projectId],
      queryFn: () => projectApiKeyApi.availableScopes(projectId),
      enabled: !!projectId,
    }),

  useCreate: (projectId: string) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (body: CreateApiKeyRequest) =>
        projectApiKeyApi.create(projectId, body),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [PROJECT_API_KEYS_QUERY_KEY, projectId],
        });
      },
    });
  },

  useUpdate: (projectId: string) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({
        keyId,
        body,
      }: {
        keyId: string;
        body: UpdateApiKeyRequest;
      }) => projectApiKeyApi.update(projectId, keyId, body),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [PROJECT_API_KEYS_QUERY_KEY, projectId],
        });
      },
    });
  },

  useRevoke: (projectId: string) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (keyId: string) => projectApiKeyApi.revoke(projectId, keyId),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: [PROJECT_API_KEYS_QUERY_KEY, projectId],
        });
      },
    });
  },
};
