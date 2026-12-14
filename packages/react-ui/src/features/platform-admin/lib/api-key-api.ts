import {
  ApiKeyResponseWithoutValue,
  ApiKeyResponseWithValue,
  CreateApiKeyRequest,
  SeekPage,
  UpdateApiKeyRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const apiKeyApi = {
  list() {
    return api.get<SeekPage<ApiKeyResponseWithoutValue>>('/v1/api-keys');
  },
  delete(keyId: string) {
    return api.delete<void>(`/v1/api-keys/${keyId}`);
  },
  create(request: CreateApiKeyRequest) {
    return api.post<ApiKeyResponseWithValue>(`/v1/api-keys/`, request);
  },
  /**
   * Edit an existing key in place. The key VALUE is never regenerated, so
   * changing permissions doesn't break the integrations already using it.
   */
  update(keyId: string, request: UpdateApiKeyRequest) {
    return api.patch<ApiKeyResponseWithoutValue, UpdateApiKeyRequest>(
      `/v1/api-keys/${keyId}`,
      request,
    );
  },
};
