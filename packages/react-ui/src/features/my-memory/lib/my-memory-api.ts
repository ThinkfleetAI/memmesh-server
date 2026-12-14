import {
  ClawdbotMemoryItem,
  MemoryFeedbackRating,
} from '@activepieces/shared';

import { api } from '@/lib/api';

/**
 * END-USER client for "what is remembered about me".
 *
 * Deliberately separate from `agentMemoryApi`, which is the OPERATOR client
 * and talks to project-scoped routes: an admin may act on any of the
 * project's memory. Everything here talks to the owner-scoped `/mine` routes
 * instead, which 404 on a memory that is not the caller's own — so the same
 * "Forget this" button cannot reach someone else's row.
 *
 * Mirrors the controller mounted at /v1/projects/:projectId/memory
 */

function basePath(projectId: string): string {
  return `/v1/projects/${projectId}/memory`;
}

export const myMemoryApi = {
  list(projectId: string, limit = 100, offset = 0): Promise<ClawdbotMemoryItem[]> {
    return api.get<ClawdbotMemoryItem[]>(
      `${basePath(projectId)}/mine?limit=${limit}&offset=${offset}`,
    );
  },
  /** Correct the wording of one of my own memories. */
  update(projectId: string, memoryId: string, content: string): Promise<ClawdbotMemoryItem> {
    return api.patch<ClawdbotMemoryItem>(`${basePath(projectId)}/mine/${memoryId}`, {
      content,
    });
  },
  /** Forget one of my own memories. */
  forget(projectId: string, memoryId: string): Promise<void> {
    return api.delete(`${basePath(projectId)}/mine/${memoryId}`);
  },
  /**
   * Rate a memory. A downvote moves retrieval trust twice as far as an upvote
   * does, and now also feeds the nightly confidence recompute — so this is a
   * correction with consequences, not a survey.
   */
  rate(
    projectId: string,
    memoryId: string,
    rating: MemoryFeedbackRating,
    comment?: string,
  ): Promise<void> {
    return api.post(`${basePath(projectId)}/feedback`, { memoryId, rating, comment });
  },
};
