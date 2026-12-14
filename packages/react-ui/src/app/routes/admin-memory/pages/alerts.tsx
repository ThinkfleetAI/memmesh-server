import { MemoryAlertsPanel } from '@/features/admin-memory/components/memory-alerts-panel';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

export default function MemoryAlertsPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <AdminMemoryShell>
      <MemoryAlertsPanel projectId={project.id} />
    </AdminMemoryShell>
  );
}
