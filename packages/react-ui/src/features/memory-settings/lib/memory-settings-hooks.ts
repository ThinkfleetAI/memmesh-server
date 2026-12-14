import {
  MemorySettings,
  UpdateMemorySettingsRequest,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { memorySettingsApi } from './memory-settings-api';

export const MEMORY_SETTINGS_QUERY_KEY = ['memory-settings'];

export const memorySettingsHooks = {
  useSettings(projectId: string) {
    return useQuery({
      queryKey: [...MEMORY_SETTINGS_QUERY_KEY, projectId],
      queryFn: () => memorySettingsApi.get(projectId),
      enabled: !!projectId,
    });
  },

  useUpdate(projectId: string) {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: UpdateMemorySettingsRequest) =>
        memorySettingsApi.update(projectId, request),
      onSuccess: (data: MemorySettings) => {
        queryClient.setQueryData(
          [...MEMORY_SETTINGS_QUERY_KEY, projectId],
          data,
        );
      },
    });
  },
};
