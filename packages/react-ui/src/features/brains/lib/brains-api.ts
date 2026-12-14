import {
  Brain,
  CreateBrainRequest,
  ListBrainsRequest,
  SeekPage,
  UpdateBrainRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export type CapabilityDescriptor = {
  ref: string;
  name: string;
  description: string;
  kind: string;
  costNote: string;
};

export const brainsApi = {
  async listCapabilities(projectId: string): Promise<CapabilityDescriptor[]> {
    return await api.get<CapabilityDescriptor[]>(
      `/v1/projects/${projectId}/brains/capabilities`,
    );
  },

  async list(
    projectId: string,
    request?: ListBrainsRequest,
  ): Promise<SeekPage<Brain>> {
    return await api.get<SeekPage<Brain>>(
      `/v1/projects/${projectId}/brains`,
      request,
    );
  },

  async get(projectId: string, brainId: string): Promise<Brain> {
    return await api.get<Brain>(`/v1/projects/${projectId}/brains/${brainId}`);
  },

  async create(projectId: string, request: CreateBrainRequest): Promise<Brain> {
    return await api.post<Brain>(`/v1/projects/${projectId}/brains`, request);
  },

  async update(
    projectId: string,
    brainId: string,
    request: UpdateBrainRequest,
  ): Promise<Brain> {
    return await api.patch<Brain>(
      `/v1/projects/${projectId}/brains/${brainId}`,
      request,
    );
  },

  async delete(projectId: string, brainId: string): Promise<void> {
    return await api.delete<void>(
      `/v1/projects/${projectId}/brains/${brainId}`,
    );
  },
};
