import {
  CreateFloBytePlanDefinitionRequest,
  UpdateFloBytePlanDefinitionRequest,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

import { planDefinitionApi } from './plan-definition-api';

const QUERY_KEY = ['flobyte-plan-definitions'] as const;
const PLATFORMS_QUERY_KEY = ['flobyte-platforms'] as const;
const PLATFORMS_ENRICHED_QUERY_KEY = ['flobyte-platforms-enriched'] as const;

export const planDefinitionQueries = {
  usePlanDefinitions: () =>
    useQuery({
      queryKey: QUERY_KEY,
      queryFn: planDefinitionApi.list,
    }),
  usePlatforms: () =>
    useQuery({
      queryKey: PLATFORMS_QUERY_KEY,
      queryFn: planDefinitionApi.listPlatforms,
    }),
  usePlatformsEnriched: () =>
    useQuery({
      queryKey: PLATFORMS_ENRICHED_QUERY_KEY,
      queryFn: planDefinitionApi.listPlatformsEnriched,
    }),
  usePlatformDetail: (platformId: string) =>
    useQuery({
      queryKey: ['flobyte-platform-detail', platformId],
      queryFn: () => planDefinitionApi.getPlatformDetail(platformId),
      enabled: !!platformId,
    }),
  usePlatformChatbots: (platformId: string, type?: string) =>
    useQuery({
      queryKey: ['flobyte-platform-chatbots', platformId, type],
      queryFn: () => planDefinitionApi.getPlatformChatbots(platformId, type),
      enabled: !!platformId,
    }),
  // Plans assignable from Lago (source of truth) — powers the Assign Plan dropdown.
  useLagoPlans: (enabled = true) =>
    useQuery({
      queryKey: ['flobyte-lago-plans'],
      queryFn: planDefinitionApi.listLagoPlans,
      enabled,
    }),
};

export const planDefinitionMutations = {
  useCreate: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (data: CreateFloBytePlanDefinitionRequest) =>
        planDefinitionApi.create(data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: QUERY_KEY });
        toast.success(t('Plan created successfully'));
      },
      onError: () => {
        toast.error(t('Failed to create plan'));
      },
    });
  },

  useUpdate: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id, data }: { id: string; data: UpdateFloBytePlanDefinitionRequest }) =>
        planDefinitionApi.update(id, data),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: QUERY_KEY });
        toast.success(t('Plan updated successfully'));
      },
      onError: () => {
        toast.error(t('Failed to update plan'));
      },
    });
  },

  useDelete: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (id: string) => planDefinitionApi.delete(id),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: QUERY_KEY });
        toast.success(t('Plan deleted'));
      },
      onError: () => {
        toast.error(t('Failed to delete plan'));
      },
    });
  },

  useAssignPlan: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ platformId, planCode }: { platformId: string; planCode: string }) =>
        planDefinitionApi.assignPlan(platformId, planCode),
      onSuccess: (res) => {
        queryClient.invalidateQueries({ queryKey: PLATFORMS_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: PLATFORMS_ENRICHED_QUERY_KEY });
        toast.success(
          res?.lagoProvisioned === false
            ? t('Plan set, but Lago provisioning did not complete — check billing logs')
            : t('Plan assigned successfully'),
        );
      },
      onError: () => {
        toast.error(t('Failed to assign plan'));
      },
    });
  },

  useDeletePlatform: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (platformId: string) =>
        planDefinitionApi.deletePlatform(platformId),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: PLATFORMS_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: PLATFORMS_ENRICHED_QUERY_KEY });
        toast.success(t('Organization deleted'));
      },
      onError: () => {
        toast.error(t('Failed to delete organization'));
      },
    });
  },

  useImpersonate: () => {
    return useMutation({
      mutationFn: (userId: string) =>
        planDefinitionApi.impersonate(userId),
      onError: () => {
        toast.error(t('Failed to impersonate user'));
      },
    });
  },
};
