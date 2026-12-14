import { GraphTimeline } from '@/features/admin-memory/components/graph-timeline';
import { InsightsPanel } from '@/features/admin-memory/components/insights-panel';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

/**
 * Memory Intelligence — surfaces the engine's SOTA layers to the customer:
 * synthesized Insights (reflection) and the point-in-time Knowledge-graph
 * timeline (bi-temporal / belief revision).
 */
export default function MemoryIntelligencePage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <AdminMemoryShell>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <InsightsPanel projectId={project.id} />
        <GraphTimeline projectId={project.id} />
      </div>
    </AdminMemoryShell>
  );
}
