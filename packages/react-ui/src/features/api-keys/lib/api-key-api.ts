import type {
  ApiKey,
  ApiKeyResponseWithValue,
  CreateApiKeyRequest,
  UpdateApiKeyRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export type ApiKeyScopeInfo = {
  scope: string;
  group: string;
  label: string;
  description: string;
};
export type AvailableScopes = { scopes: string[]; catalog?: ApiKeyScopeInfo[] };

/**
 * Unified project-scoped API keys client. Targets
 * /v1/projects/:projectId/api-keys, which covers both the legacy engage
 * use case and the new unified-key flow (platform scopes + engage scopes
 * + optional location scope + rate limit + expiry + soft revoke).
 */
export const projectApiKeyApi = {
  async list(projectId: string): Promise<ApiKey[]> {
    return await api.get<ApiKey[]>(
      `/v1/projects/${projectId}/api-keys`,
    );
  },

  async availableScopes(projectId: string): Promise<AvailableScopes> {
    return await api.get<AvailableScopes>(
      `/v1/projects/${projectId}/api-keys/scopes`,
    );
  },

  async create(
    projectId: string,
    body: CreateApiKeyRequest,
  ): Promise<ApiKeyResponseWithValue> {
    return await api.post<ApiKeyResponseWithValue>(
      `/v1/projects/${projectId}/api-keys`,
      body,
    );
  },

  async update(
    projectId: string,
    keyId: string,
    body: UpdateApiKeyRequest,
  ): Promise<ApiKey> {
    return await api.patch<ApiKey>(
      `/v1/projects/${projectId}/api-keys/${keyId}`,
      body,
    );
  },

  async revoke(
    projectId: string,
    keyId: string,
  ): Promise<{ revoked: true }> {
    return await api.delete<{ revoked: true }>(
      `/v1/projects/${projectId}/api-keys/${keyId}`,
    );
  },
};
