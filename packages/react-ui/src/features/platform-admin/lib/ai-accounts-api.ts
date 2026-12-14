import { api } from '@/lib/api';

export type AiDeveloperAccountProvider =
  | 'anthropic'
  | 'openai'
  | 'google'
  | 'aws_bedrock'
  | 'azure_openai'
  | 'github_copilot'
  | 'cursor';

export type AiDeveloperAccountType = 'api_key' | 'subscription';

export type AiDeveloperAccountStatus =
  | 'active'
  | 'suspended'
  | 'expired'
  | 'pending';

export type AiDeveloperAccount = {
  id: string;
  created: string;
  updated: string;
  platformId: string;
  userId: string | null;
  provider: AiDeveloperAccountProvider;
  accountType: AiDeveloperAccountType;
  displayName: string;
  status: AiDeveloperAccountStatus;
  apiKeyEncrypted: string | null;
  apiKeyHint: string | null;
  keyCreatedAt: string | null;
  keyExpiresAt: string | null;
  subscriptionPlan: string | null;
  subscriptionCostMonthly: number | null;
  renewalDate: string | null;
  lastUsedAt: string | null;
  totalTokensUsed: number;
  totalCostUsd: number;
  teamId: string | null;
  notes: string | null;
};

export type AiAccountUsageSummary = {
  totalAccounts: number;
  activeAccounts: number;
  suspendedAccounts: number;
  expiredAccounts: number;
  pendingAccounts: number;
  totalMonthlySubscriptionCost: number;
  totalApiCostUsd: number;
  totalTokensUsed: number;
  assignedAccounts: number;
  unassignedAccounts: number;
  providerBreakdown: Record<string, number>;
};

export type AiProviderInfo = {
  id: string;
  name: string;
  plans: string[];
  apiKeyPrefix: string;
};

export type CreateAiAccountRequest = {
  provider: AiDeveloperAccountProvider;
  accountType: AiDeveloperAccountType;
  displayName: string;
  userId?: string | null;
  apiKey?: string;
  subscriptionPlan?: string;
  subscriptionCostMonthly?: number;
  renewalDate?: string;
  teamId?: string;
  notes?: string;
};

export type UpdateAiAccountRequest = {
  displayName?: string;
  status?: AiDeveloperAccountStatus;
  subscriptionPlan?: string;
  subscriptionCostMonthly?: number;
  renewalDate?: string;
  teamId?: string;
  notes?: string;
  keyExpiresAt?: string;
};

export const aiAccountsApi = {
  list(params?: {
    userId?: string;
    provider?: string;
    status?: string;
    accountType?: string;
  }): Promise<AiDeveloperAccount[]> {
    return api.get<AiDeveloperAccount[]>('/v1/ai-accounts', params);
  },

  create(request: CreateAiAccountRequest): Promise<AiDeveloperAccount> {
    return api.post<AiDeveloperAccount>('/v1/ai-accounts', request);
  },

  update(id: string, request: UpdateAiAccountRequest): Promise<AiDeveloperAccount> {
    return api.patch<AiDeveloperAccount>(`/v1/ai-accounts/${id}`, request);
  },

  delete(id: string): Promise<void> {
    return api.delete<void>(`/v1/ai-accounts/${id}`);
  },

  assign(id: string, userId: string | null): Promise<AiDeveloperAccount> {
    return api.post<AiDeveloperAccount>(`/v1/ai-accounts/${id}/assign`, {
      userId,
    });
  },

  rotateKey(id: string, newKey: string): Promise<AiDeveloperAccount> {
    return api.post<AiDeveloperAccount>(`/v1/ai-accounts/${id}/rotate`, {
      newKey,
    });
  },

  getSummary(): Promise<AiAccountUsageSummary> {
    return api.get<AiAccountUsageSummary>('/v1/ai-accounts/summary');
  },

  getProviders(): Promise<AiProviderInfo[]> {
    return api.get<AiProviderInfo[]>('/v1/ai-accounts/providers');
  },
};
