import { KnowledgeGraphTab } from '@/features/admin-memory/components/knowledge-graph-tab';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

export default function MemoryGraphPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <AdminMemoryShell>
      <KnowledgeGraphTab projectId={project.id} />
    </AdminMemoryShell>
  );
}
