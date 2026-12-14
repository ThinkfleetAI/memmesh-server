import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

import {
  AddDashboardTileRequest,
  DashboardOnboardingStatus,
  DashboardTileConfig,
  SaveDashboardLayoutRequest,
} from '@activepieces/shared';

import { dashboardApi } from './dashboard-api';

export const dashboardKeys = {
  config: ['dashboard-config'] as const,
  tileData: (tileId: string) => ['dashboard-tile', tileId] as const,
  suggestions: ['dashboard-suggestions'] as const,
};

// ─── Queries ─────────────────────────────────────────────────────

export const dashboardQueries = {
  useDashboardConfig: () =>
    useQuery({
      queryKey: dashboardKeys.config,
      queryFn: () => dashboardApi.getConfig(),
    }),

  useTileData: (tileId: string | undefined, enabled = true) =>
    useQuery({
      queryKey: dashboardKeys.tileData(tileId ?? ''),
      queryFn: () => dashboardApi.getTileData(tileId!),
      enabled: !!tileId && enabled,
      refetchInterval: 5 * 60 * 1000, // 5 minutes
      staleTime: 2 * 60 * 1000, // 2 minutes
    }),

  useSuggestions: (onboardingComplete: boolean) =>
    useQuery({
      queryKey: dashboardKeys.suggestions,
      queryFn: () => dashboardApi.getSuggestions(),
      enabled: onboardingComplete,
      staleTime: 30 * 60 * 1000, // 30 minutes
    }),
};

// ─── Mutations ───────────────────────────────────────────────────

export const dashboardMutations = {
  useSaveLayout: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: SaveDashboardLayoutRequest) =>
        dashboardApi.saveLayout(request),
      onSuccess: (data) => {
        queryClient.setQueryData(dashboardKeys.config, data);
      },
      onError: () => toast.error(t('Failed to save dashboard layout')),
    });
  },

  useAddTile: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: AddDashboardTileRequest) =>
        dashboardApi.addTile(request),
      onSuccess: (data) => {
        queryClient.setQueryData(dashboardKeys.config, data);
        toast.success(t('Tile added'));
      },
      onError: () => toast.error(t('Failed to add tile')),
    });
  },

  useRemoveTile: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (tileId: string) => dashboardApi.removeTile(tileId),
      onSuccess: (data) => {
        queryClient.setQueryData(dashboardKeys.config, data);
        toast.success(t('Tile removed'));
      },
      onError: () => toast.error(t('Failed to remove tile')),
    });
  },

  useRefreshTile: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (tileId: string) => dashboardApi.refreshTile(tileId),
      onSuccess: (data) => {
        queryClient.setQueryData(dashboardKeys.tileData(data.tileId), data);
      },
    });
  },
};

// ─── Helpers ─────────────────────────────────────────────────────

export function useReorderTiles() {
  const saveLayout = dashboardMutations.useSaveLayout();

  return (tiles: DashboardTileConfig[]) => {
    const reordered = tiles.map((tile, index) => ({
      ...tile,
      position: index,
    }));
    saveLayout.mutate({ layout: reordered });
  };
}
