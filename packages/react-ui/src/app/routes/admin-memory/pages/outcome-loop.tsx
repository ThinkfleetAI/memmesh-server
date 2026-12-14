import { OutcomeLoopPanel } from '@/features/admin-memory/components/outcome-loop-panel';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

export default function MemoryOutcomeLoopPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <AdminMemoryShell>
      <OutcomeLoopPanel projectId={project.id} />
    </AdminMemoryShell>
  );
}
