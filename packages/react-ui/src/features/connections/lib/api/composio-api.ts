import { api } from '@/lib/api';

export interface ComposioMappedApp {
  composioSlug: string;
  composioName: string;
  composioLogo?: string;
  pieceName: string | null;
  supportsOAuth: boolean;
}

export const composioApi = {
  isConfigured() {
    return api.get<{ configured: boolean }>('/v1/composio/configured');
  },

  listMappedApps() {
    return api.get<ComposioMappedApp[]>('/v1/composio/apps/mapped');
  },

  initiate(params: {
    pieceName: string;
    projectId: string;
    displayName: string;
  }) {
    return api.post<{ redirectUrl: string; pendingId: string; composioAccountId: string }>(
      '/v1/composio/initiate',
      params,
    );
  },

  finalize(params: {
    composioAccountId: string;
    pieceName: string;
    projectId: string;
    displayName: string;
  }) {
    return api.post<{ success: boolean; connectionId?: string; error?: string }>(
      '/v1/composio/finalize',
      params,
    );
  },

  checkStatus(composioAccountId: string) {
    return api.get<{ status: string }>(
      `/v1/composio/status/${composioAccountId}`,
    );
  },
};
