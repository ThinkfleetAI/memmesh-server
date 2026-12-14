import { UpsertOAuth2AppRequest } from '@activepieces/shared';
import { ApEdition, ApFlagId, AppConnectionType } from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { PiecesOAuth2AppsMap } from '@/lib/oauth2-utils';

import { composioApi, ComposioMappedApp } from './api/composio-api';
import { oauthAppsApi } from './api/oauth-apps';

export const oauthAppsMutations = {
  useDeleteOAuthApp: (refetch: () => void, setOpen: (open: boolean) => void) =>
    useMutation({
      mutationFn: async (credentialId: string) => {
        await oauthAppsApi.delete(credentialId);
        refetch();
      },
      onSuccess: () => {
        toast.success(t('OAuth2 Credentials Deleted'), {
          duration: 3000,
        });
        setOpen(false);
      },
    }),

  useUpsertOAuthApp: (
    refetch: () => void,
    setOpen: (open: boolean) => void,
    onConfigurationDone: () => void,
  ) =>
    useMutation({
      mutationFn: async (request: UpsertOAuth2AppRequest) => {
        await oauthAppsApi.upsert(request);
        refetch();
      },
      onSuccess: () => {
        toast.success(t('OAuth2 Credentials Updated'), {
          duration: 3000,
        });
        onConfigurationDone();
        setOpen(false);
      },
    }),
};

export const oauthAppsQueries = {
  useOAuthAppConfigured(pieceId: string) {
    const query = useQuery({
      queryKey: ['oauth2-apps-configured'],
      queryFn: async () => {
        const response = await oauthAppsApi.listPlatformOAuth2Apps({
          limit: 1000000,
        });
        return response.data;
      },
      select: (data) => {
        return data.find((app) => app.pieceName === pieceId);
      },
      staleTime: Infinity,
    });
    return {
      refetch: query.refetch,
      oauth2App: query.data,
    };
  },
  usePiecesOAuth2AppsMap() {
    const { platform } = platformHooks.useCurrentPlatform();
    const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);

    return useQuery<PiecesOAuth2AppsMap, Error>({
      queryKey: ['oauth-apps'],
      queryFn: async () => {
        const isNonCommunity = edition !== ApEdition.COMMUNITY;

        // Fetch all sources in parallel
        const [platformApps, globalApps, cloudApps, composioApps] =
          await Promise.all([
            isNonCommunity
              ? oauthAppsApi
                  .listPlatformOAuth2Apps({
                    limit: 1000000,
                    cursor: undefined,
                  })
                  .catch(() => ({ data: [] as any[] }))
              : { data: [] },
            isNonCommunity
              ? oauthAppsApi
                  .listGlobalOAuth2Apps({ limit: 1000000 })
                  .catch(() => ({ data: [] as any[] }))
              : { data: [] },
            !platform.cloudAuthEnabled
              ? ({} as Record<string, { clientId: string }>)
              : oauthAppsApi
                  .listCloudOAuth2Apps(edition!)
                  .catch(() => ({}) as Record<string, { clientId: string }>),
            // Composio mapped apps — the backend has a 30-min in-memory cache,
            // so the toolkit-list fetch is only slow on the first request per
            // pod. We tolerate that cost in exchange for showing operators a
            // "Connect through Composio" path that doesn't require them to
            // configure their own OAuth app per provider.
            composioApi.listMappedApps().catch(() => [] as ComposioMappedApp[]),
          ]);

        const appsMap: PiecesOAuth2AppsMap = {};

        // Layer 1: Cloud apps (lowest priority)
        Object.entries(cloudApps).forEach(([pieceName, app]) => {
          appsMap[pieceName] = {
            cloudOAuth2App: {
              oauth2Type: AppConnectionType.CLOUD_OAUTH2,
              clientId: app.clientId,
            },
            platformOAuth2App: null,
          };
        });

        // Layer 2: Global apps (override cloud, appear as PLATFORM_OAUTH2)
        globalApps.data.forEach((app) => {
          appsMap[app.pieceName] = {
            platformOAuth2App: {
              oauth2Type: AppConnectionType.PLATFORM_OAUTH2,
              clientId: app.clientId,
            },
            cloudOAuth2App: appsMap[app.pieceName]?.cloudOAuth2App ?? null,
          };
        });

        // Layer 3: Platform-specific apps (highest priority, override global)
        platformApps.data.forEach((app) => {
          appsMap[app.pieceName] = {
            platformOAuth2App: {
              oauth2Type: AppConnectionType.PLATFORM_OAUTH2,
              clientId: app.clientId,
            },
            cloudOAuth2App: appsMap[app.pieceName]?.cloudOAuth2App ?? null,
          };
        });

        // Layer 4: Composio availability (adds composioAvailable flag)
        composioApps.forEach((app) => {
          if (app.pieceName) {
            const existing = appsMap[app.pieceName];
            if (existing) {
              existing.composioAvailable = true;
            } else {
              appsMap[app.pieceName] = {
                cloudOAuth2App: null,
                platformOAuth2App: null,
                composioAvailable: true,
              };
            }
          }
        });

        return appsMap;
      },
      staleTime: 300000, // 5 minutes — OAuth app config doesn't change often
    });
  },
};

export type PieceToClientIdMap = {
  [
    pieceName: `${string}-${
      | AppConnectionType.CLOUD_OAUTH2
      | AppConnectionType.PLATFORM_OAUTH2}`
  ]: {
    oauth2Type:
      | AppConnectionType.CLOUD_OAUTH2
      | AppConnectionType.PLATFORM_OAUTH2;
    clientId: string;
  };
};
