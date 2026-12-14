import { MemoryPrecedencePolicy } from '@activepieces/shared';

import { api } from '@/lib/api';

// ─── Memory precedence policy ("who wins when two memories disagree") ───
// Steward-managed (MANAGE_MEMORY_POLICY). GET is read-tier; PUT is steward.

const base = (projectId: string) =>
  `/v1/projects/${projectId}/admin/memory/precedence`;

export const memoryPrecedenceApi = {
  get(projectId: string): Promise<MemoryPrecedencePolicy> {
    return api.get<MemoryPrecedencePolicy>(base(projectId));
  },
  save(
    projectId: string,
    body: MemoryPrecedencePolicy,
  ): Promise<MemoryPrecedencePolicy> {
    return api.put<MemoryPrecedencePolicy, MemoryPrecedencePolicy>(
      base(projectId),
      body,
    );
  },
};
