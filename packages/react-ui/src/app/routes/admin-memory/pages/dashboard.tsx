import { ValueSummaryCard } from '@/features/admin-memory/components/value-summary-card';
import { projectCollectionUtils } from '@/hooks/project-collection';

import {
  AnalyticsTab,
  ScopeDistribution,
  StatsCards,
} from '../index';
import { AdminMemoryShell } from '../shell';

export default function MemoryDashboardPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;

  return (
    <AdminMemoryShell>
      <StatsCards projectId={projectId} />
      <ValueSummaryCard projectId={projectId} />
      <ScopeDistribution projectId={projectId} />
      <AnalyticsTab projectId={projectId} />
    </AdminMemoryShell>
  );
}
