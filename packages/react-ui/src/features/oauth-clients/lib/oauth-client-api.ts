import {
  CreateOAuthClientRequest,
  OAuthClient,
  OAuthClientWithSecret,
  SeekPage,
  UpdateOAuthClientRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

/**
 * Platform-admin management of OAuth clients — the registry that lets web MCP
 * clients sign a user in.
 *
 * Most connectors never appear here by hand: Claude and ChatGPT register
 * themselves dynamically and show up as DYNAMIC rows. Creating one manually is
 * for clients that can't self-register and need credentials pasted in.
 */
export const oauthClientApi = {
  list(): Promise<SeekPage<OAuthClient>> {
    return api.get<SeekPage<OAuthClient>>('/v1/oauth-clients');
  },

  /** The response carries the secret — the only time it ever exists. */
  create(request: CreateOAuthClientRequest): Promise<OAuthClientWithSecret> {
    return api.post<OAuthClientWithSecret, CreateOAuthClientRequest>(
      '/v1/oauth-clients',
      request,
    );
  },

  update(
    id: string,
    request: UpdateOAuthClientRequest,
  ): Promise<OAuthClient> {
    return api.patch<OAuthClient>(`/v1/oauth-clients/${id}`, request);
  },

  /** Invalidates the previous secret immediately — there is no overlap window. */
  rotateSecret(id: string): Promise<OAuthClientWithSecret> {
    return api.post<OAuthClientWithSecret, undefined>(
      `/v1/oauth-clients/${id}/rotate-secret`,
      undefined,
    );
  },

  /** Cascades to the client's live tokens, so connections drop at once. */
  delete(id: string): Promise<void> {
    return api.delete<void>(`/v1/oauth-clients/${id}`);
  },
};
