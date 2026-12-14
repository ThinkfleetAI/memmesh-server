import {
  BrainConnectorSource,
  CreateConnectorSourceRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

/**
 * What a refresh actually ingested. `observations` is the number that matters
 * for predictions: facts feed recall, observations feed predict/behaviors, and
 * a source that returns facts but zero observations has landed data the
 * prediction engine cannot see. The panel surfaces both for exactly that reason.
 */
export type RefreshReport = {
  facts: number;
  observations: number;
  nextCursor?: string;
};

export const brainSourcesApi = {
  async list(
    projectId: string,
    brainId: string,
  ): Promise<BrainConnectorSource[]> {
    return await api.get<BrainConnectorSource[]>(
      `/v1/projects/${projectId}/brains/${brainId}/sources`,
    );
  },

  async create(
    projectId: string,
    brainId: string,
    request: CreateConnectorSourceRequest,
  ): Promise<BrainConnectorSource> {
    return await api.post<BrainConnectorSource>(
      `/v1/projects/${projectId}/brains/${brainId}/sources`,
      request,
    );
  },

  async delete(
    projectId: string,
    brainId: string,
    sourceId: string,
  ): Promise<void> {
    return await api.delete<void>(
      `/v1/projects/${projectId}/brains/${brainId}/sources/${sourceId}`,
    );
  },

  async refresh(
    projectId: string,
    brainId: string,
    sourceId: string,
  ): Promise<RefreshReport> {
    return await api.post<RefreshReport>(
      `/v1/projects/${projectId}/brains/${brainId}/sources/${sourceId}/refresh`,
      {},
    );
  },
};
