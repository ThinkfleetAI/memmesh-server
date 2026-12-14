import {
  CatalogBrain,
  CreateMeshKeyRequest,
  ListCatalogRequest,
  MeshKey,
  MeshKeyWithValue,
  SeekPage,
} from '@activepieces/shared';

import { api } from '@/lib/api';

// ─── The buy side (MR-13) ───────────────────────────────────────────
// Catalog browse is cross-project and not scoped to a project; MeshKeys are
// issued per project (the buyer). Consumption itself happens over MCP at
// POST /v1/brains/:brainId/mcp-server/http with the MeshKey as bearer — the
// UI never proxies that, it just hands the developer the URL and the key.

export const brainCatalogApi = {
  list(request: ListCatalogRequest = {}): Promise<SeekPage<CatalogBrain>> {
    return api.get<SeekPage<CatalogBrain>>('/v1/brains/catalog', request);
  },

  get(brainId: string): Promise<CatalogBrain> {
    return api.get<CatalogBrain>(`/v1/brains/catalog/${brainId}`);
  },
};

export const meshKeyApi = {
  list(projectId: string): Promise<SeekPage<MeshKey>> {
    return api.get<SeekPage<MeshKey>>(`/v1/projects/${projectId}/mesh-keys`);
  },

  /** The response carries the plaintext `value` — the only time it ever exists. */
  create(
    projectId: string,
    request: CreateMeshKeyRequest,
  ): Promise<MeshKeyWithValue> {
    return api.post<MeshKeyWithValue, CreateMeshKeyRequest>(
      `/v1/projects/${projectId}/mesh-keys`,
      request,
    );
  },

  revoke(projectId: string, meshKeyId: string): Promise<MeshKey> {
    return api.delete<MeshKey>(
      `/v1/projects/${projectId}/mesh-keys/${meshKeyId}`,
    );
  },
};

/** The MCP endpoint a developer points their agent at for a given brain. */
export function brainMcpUrl(brainId: string): string {
  return `${window.location.origin}/api/v1/brains/${brainId}/mcp-server/http`;
}
