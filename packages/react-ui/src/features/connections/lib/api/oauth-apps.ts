import {
  ApFlagId,
  ListOAuth2AppRequest,
  OAuthApp,
  UpsertOAuth2AppRequest,
} from '@activepieces/shared';
import { ApEdition, SeekPage } from '@activepieces/shared';

import { api } from '@/lib/api';
import { flagsApi } from '@/lib/flags-api';

let _cloudOAuthUrl: string | null = null;

async function getCloudOAuthUrl(): Promise<string> {
  if (_cloudOAuthUrl) return _cloudOAuthUrl;
  const flags = await flagsApi.getAll();
  _cloudOAuthUrl = (flags[ApFlagId.CLOUD_OAUTH_URL] as string) ?? '';
  return _cloudOAuthUrl;
}

export const oauthAppsApi = {
  async listCloudOAuth2Apps(
    edition: ApEdition,
  ): Promise<Record<string, { clientId: string }>> {
    const baseUrl = await getCloudOAuthUrl();
    return api.get<Record<string, { clientId: string }>>(
      `${baseUrl}/apps`,
      {
        edition,
      },
    );
  },
  listPlatformOAuth2Apps(request: ListOAuth2AppRequest) {
    return api.get<SeekPage<OAuthApp>>('/v1/oauth-apps', request);
  },
  listGlobalOAuth2Apps(request?: ListOAuth2AppRequest) {
    return api.get<SeekPage<OAuthApp>>('/v1/global-oauth-apps', request ?? {});
  },
  delete(credentialId: string) {
    return api.delete<void>(`/v1/oauth-apps/${credentialId}`);
  },
  upsert(request: UpsertOAuth2AppRequest) {
    return api.post<OAuthApp>('/v1/oauth-apps', request);
  },
  upsertGlobal(request: UpsertOAuth2AppRequest) {
    return api.post<OAuthApp>('/v1/global-oauth-apps', request);
  },
  deleteGlobal(id: string) {
    return api.delete<void>(`/v1/global-oauth-apps/${id}`);
  },
};
