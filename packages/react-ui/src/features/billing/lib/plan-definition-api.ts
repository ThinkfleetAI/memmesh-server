import {
  FloBytePlanDefinition,
  CreateFloBytePlanDefinitionRequest,
  SeekPage,
  UpdateFloBytePlanDefinitionRequest,
  UserWithMetaInformation,
  FloByteAdminPlatformSummary,
  FloByteAdminPlatformDetail,
  FloByteAdminChatbotSummary,
  FloByteAdminImpersonateResponse,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export type PlatformSummary = {
  id: string;
  name: string;
  plan: string | null;
};

// A plan from the Lago org (the source of truth for what's assignable).
export type LagoPlanSummary = {
  code: string;
  name: string;
  interval: string;
  amountCents: number;
  currency: string;
};

export const planDefinitionApi = {
  async list(): Promise<SeekPage<FloBytePlanDefinition>> {
    const data = await api.get<FloBytePlanDefinition[]>('/v1/flobyte-admin/plans');
    return { data, next: null, previous: null };
  },
  create(data: CreateFloBytePlanDefinitionRequest): Promise<FloBytePlanDefinition> {
    return api.post<FloBytePlanDefinition>('/v1/flobyte-admin/plans', data);
  },
  update(id: string, data: UpdateFloBytePlanDefinitionRequest): Promise<FloBytePlanDefinition> {
    return api.patch<FloBytePlanDefinition>(`/v1/flobyte-admin/plans/${id}`, data);
  },
  delete(id: string): Promise<void> {
    return api.delete<void>(`/v1/flobyte-admin/plans/${id}`);
  },
  listPlatforms(): Promise<PlatformSummary[]> {
    return api.get<PlatformSummary[]>('/v1/flobyte-admin/platforms');
  },
  listPlatformsEnriched(): Promise<FloByteAdminPlatformSummary[]> {
    return api.get<FloByteAdminPlatformSummary[]>('/v1/flobyte-admin/platforms');
  },
  getPlatformDetail(platformId: string): Promise<FloByteAdminPlatformDetail> {
    return api.get<FloByteAdminPlatformDetail>(`/v1/flobyte-admin/platforms/${platformId}`);
  },
  getPlatformChatbots(platformId: string, type?: string): Promise<FloByteAdminChatbotSummary[]> {
    const params: Record<string, string> = {};
    if (type) params.type = type;
    return api.get<FloByteAdminChatbotSummary[]>(`/v1/flobyte-admin/platforms/${platformId}/chatbots`, params);
  },
  deletePlatform(platformId: string): Promise<void> {
    return api.delete<void>(`/v1/flobyte-admin/platforms/${platformId}`);
  },
  impersonate(userId: string): Promise<FloByteAdminImpersonateResponse> {
    return api.post<FloByteAdminImpersonateResponse>('/v1/flobyte-admin/impersonate', { userId });
  },
  listLagoPlans(): Promise<LagoPlanSummary[]> {
    return api.get<LagoPlanSummary[]>('/v1/flobyte-admin/lago-plans');
  },
  // Assign by Lago plan code (source of truth). planDefinitionId is still
  // accepted server-side for the legacy local-catalog path.
  assignPlan(
    platformId: string,
    planCode: string,
  ): Promise<{
    success: boolean;
    planName: string;
    lagoProvisioned: boolean;
    planTier: string;
    memoryCap: number;
  }> {
    return api.post(`/v1/flobyte-admin/platforms/${platformId}/assign-plan`, { planCode });
  },
  listAllUsers(cursor?: string, limit?: number): Promise<SeekPage<UserWithMetaInformation>> {
    const params: Record<string, string> = {};
    if (cursor) params.cursor = cursor;
    if (limit) params.limit = String(limit);
    return api.get<SeekPage<UserWithMetaInformation>>('/v1/flobyte-admin/users', params);
  },
};
