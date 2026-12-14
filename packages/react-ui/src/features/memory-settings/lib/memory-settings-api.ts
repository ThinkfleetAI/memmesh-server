import {
  MemorySettings,
  UpdateMemorySettingsRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

// ─── Engine request defaults ────────────────────────────────────────
// Per-project defaults the shell injects into engine calls when the caller
// omits a value. Distinct from the retrieval weight blend (memory-tuning-api),
// which decides how retrieved memory is *ranked*.

export const memorySettingsApi = {
  get(projectId: string): Promise<MemorySettings> {
    return api.get<MemorySettings>(`/v1/projects/${projectId}/memory-settings`);
  },

  update(
    projectId: string,
    request: UpdateMemorySettingsRequest,
  ): Promise<MemorySettings> {
    return api.put<MemorySettings, UpdateMemorySettingsRequest>(
      `/v1/projects/${projectId}/memory-settings`,
      request,
    );
  },
};
