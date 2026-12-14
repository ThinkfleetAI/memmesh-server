import {
  AddDashboardTileRequest,
  CompleteOnboardingRequest,
  DashboardConfig,
  DashboardTileData,
  SaveDashboardLayoutRequest,
  TileSuggestion,
} from '@activepieces/shared';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

function basePath() {
  const projectId = authenticationSession.getProjectId();
  return `/v1/projects/${projectId}/dashboard`;
}

export const dashboardApi = {
  getConfig(): Promise<DashboardConfig> {
    return api.get<DashboardConfig>(basePath());
  },

  saveLayout(request: SaveDashboardLayoutRequest): Promise<DashboardConfig> {
    return api.patch<DashboardConfig>(basePath(), request);
  },

  addTile(request: AddDashboardTileRequest): Promise<DashboardConfig> {
    return api.post<DashboardConfig>(`${basePath()}/tiles`, request);
  },

  removeTile(tileId: string): Promise<DashboardConfig> {
    return api.delete<DashboardConfig>(`${basePath()}/tiles/${tileId}`);
  },

  getTileData(tileId: string): Promise<DashboardTileData> {
    return api.get<DashboardTileData>(`${basePath()}/tiles/${tileId}/data`);
  },

  refreshTile(tileId: string): Promise<DashboardTileData> {
    return api.post<DashboardTileData>(
      `${basePath()}/tiles/${tileId}/refresh`,
      {},
    );
  },

  getSuggestions(): Promise<TileSuggestion[]> {
    return api.get<TileSuggestion[]>(`${basePath()}/suggestions`);
  },

  completeOnboarding(request: CompleteOnboardingRequest): Promise<DashboardConfig> {
    return api.post<DashboardConfig>(`${basePath()}/onboarding/complete`, request);
  },
};
