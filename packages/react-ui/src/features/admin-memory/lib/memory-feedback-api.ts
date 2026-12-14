import { MemoryFeedbackRating } from '@activepieces/shared';

import { api } from '@/lib/api';

export const memoryFeedbackApi = {
  async submit(
    projectId: string,
    params: {
      memoryId: string;
      responseId?: string;
      rating: MemoryFeedbackRating;
      comment?: string;
    },
  ): Promise<void> {
    await api.post(`/v1/projects/${projectId}/memory/feedback`, params);
  },
};
