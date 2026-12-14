import { api } from '@/lib/api';

export type UsageSummary = {
  totalCostCents: number;
  totalRequests: number;
  activeUsers: number;
  activeProjects: number;
  categoryBreakdown: Array<{
    category: string;
    totalCostCents: number;
    totalRequests: number;
  }>;
};

export type UserUsageRow = {
  userId: string;
  email: string;
  projectId: string;
  projectName: string;
  totalCostCents: number;
  totalRequests: number;
  lastActive: string;
};

export type ProjectUsageRow = {
  projectId: string;
  projectName: string;
  totalCostCents: number;
  totalRequests: number;
  userCount: number;
};

export type UserConversationRow = {
  conversationId: string;
  chatbotId: string;
  totalCostCents: number;
  totalRequests: number;
  startedAt: string;
  lastMessageAt: string;
};

export type TrendingDataPoint = {
  date: string;
  totalCostCents: number;
  totalRequests: number;
};

export type DateRangeFilter = {
  startDate?: string;
  endDate?: string;
};

export const usageAnalyticsApi = {
  getSummary(params?: DateRangeFilter): Promise<UsageSummary> {
    return api.get<UsageSummary>('/v1/platform-usage/summary', params);
  },

  getByUser(params?: DateRangeFilter & {
    projectId?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ data: UserUsageRow[]; next: string | null }> {
    return api.get('/v1/platform-usage/by-user', params);
  },

  getByProject(
    params?: DateRangeFilter,
  ): Promise<{ data: ProjectUsageRow[] }> {
    return api.get('/v1/platform-usage/by-project', params);
  },

  getUserConversations(
    userId: string,
    params?: DateRangeFilter & { cursor?: string; limit?: number },
  ): Promise<{ data: UserConversationRow[]; next: string | null }> {
    return api.get(`/v1/platform-usage/user/${userId}/conversations`, params);
  },

  getTrending(params?: { days?: number }): Promise<{
    data: TrendingDataPoint[];
  }> {
    return api.get('/v1/platform-usage/trending', params);
  },
};
