import type {
  CreateSecretRequest,
  PlatformSecret,
  PlatformSecretWithValue,
} from '@activepieces/shared';

import { api } from '@/lib/api';

/**
 * Project secrets client. Targets the unified /v1/projects/:projectId/secrets
 * surface (the secrets broker's store) plus the human reveal route added for
 * the management UI. Values are encrypted at rest; only `reveal` returns one,
 * and only to a permitted user.
 */
export const projectSecretApi = {
  async list(projectId: string): Promise<PlatformSecret[]> {
    return await api.get<PlatformSecret[]>(`/v1/projects/${projectId}/secrets`);
  },

  async create(
    projectId: string,
    body: CreateSecretRequest,
  ): Promise<PlatformSecret> {
    return await api.post<PlatformSecret>(
      `/v1/projects/${projectId}/secrets`,
      body,
    );
  },

  async reveal(
    projectId: string,
    secretId: string,
  ): Promise<PlatformSecretWithValue> {
    return await api.get<PlatformSecretWithValue>(
      `/v1/projects/${projectId}/secrets/${secretId}/reveal`,
    );
  },

  async delete(projectId: string, secretId: string): Promise<void> {
    return await api.delete<void>(
      `/v1/projects/${projectId}/secrets/${secretId}`,
    );
  },
};
