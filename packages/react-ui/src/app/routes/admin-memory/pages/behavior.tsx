import { PatternsPanel } from '@/features/memory-dashboard/components/patterns-panel';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

export default function MemoryBehaviorPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <AdminMemoryShell>
      <PatternsPanel projectId={project.id} />
    </AdminMemoryShell>
  );
}
