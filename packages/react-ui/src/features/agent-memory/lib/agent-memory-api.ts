import {
  ClawdbotMemoryItem,
  MemoryItemSource,
  MemoryItemType,
  MemoryScope,
  MemoryStatus,
  UpdateMemoryItemRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

/**
 * Operator-facing client for the agent_memory API. Lets the chatbot
 * builder's Memory tab show what the agent has learned and let the
 * operator approve / reject / edit / delete remembered facts.
 *
 * Mirrors the controller mounted at
 *   /v1/projects/:projectId/chatbots/:chatbotId/memory
 */

export type ListMemoryQuery = {
  type?: MemoryItemType;
  scope?: MemoryScope;
  status?: MemoryStatus;
  source?: MemoryItemSource;
  limit?: number;
  offset?: number;
};

function basePath(projectId: string, chatbotId: string): string {
  return `/v1/projects/${projectId}/chatbots/${chatbotId}/memory`;
}

function toQuery(query: ListMemoryQuery | undefined): string {
  if (!query) return '';
  const parts: string[] = [];
  if (query.type) parts.push(`type=${encodeURIComponent(query.type)}`);
  if (query.scope) parts.push(`scope=${encodeURIComponent(query.scope)}`);
  if (query.status) parts.push(`status=${encodeURIComponent(query.status)}`);
  if (query.source) parts.push(`source=${encodeURIComponent(query.source)}`);
  if (query.limit) parts.push(`limit=${query.limit}`);
  if (query.offset) parts.push(`offset=${query.offset}`);
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

export const agentMemoryApi = {
  list(
    projectId: string,
    chatbotId: string,
    query?: ListMemoryQuery,
  ): Promise<ClawdbotMemoryItem[]> {
    return api.get<ClawdbotMemoryItem[]>(`${basePath(projectId, chatbotId)}${toQuery(query)}`);
  },
  update(
    projectId: string,
    chatbotId: string,
    memoryId: string,
    body: UpdateMemoryItemRequest,
  ): Promise<ClawdbotMemoryItem> {
    return api.patch<ClawdbotMemoryItem>(`${basePath(projectId, chatbotId)}/${memoryId}`, body);
  },
  confirm(
    projectId: string,
    chatbotId: string,
    memoryId: string,
    status: MemoryStatus,
  ): Promise<ClawdbotMemoryItem> {
    return api.post<ClawdbotMemoryItem>(`${basePath(projectId, chatbotId)}/${memoryId}/confirm`, {
      status,
    });
  },
  remove(projectId: string, chatbotId: string, memoryId: string): Promise<void> {
    return api.delete(`${basePath(projectId, chatbotId)}/${memoryId}`);
  },
};
