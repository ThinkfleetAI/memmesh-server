import ProjectApiKeysPage from '@/app/routes/api-keys';

import { AdminMemoryShell } from '../shell';

/**
 * Memory-console API Keys page. Reuses the existing project-scoped API key
 * management UI (`@/app/routes/api-keys`), which is backed by
 * GET/POST /v1/projects/:projectId/api-keys, PATCH/DELETE .../:keyId, and
 * GET .../api-keys/scopes. These same keys authorize the memory MCP /
 * engine sidecar.
 */
export default function MemoryApiKeysPage() {
  return (
    <AdminMemoryShell>
      <ProjectApiKeysPage />
    </AdminMemoryShell>
  );
}
