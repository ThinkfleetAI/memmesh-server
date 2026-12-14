import { ComplianceDashboardCard } from '@/features/admin-memory/components/compliance-dashboard-card';
import { CompliancePacksTab } from '@/features/admin-memory/components/compliance-packs-tab';
import { SecretGrantsCard } from '@/features/admin-memory/components/secret-grants-card';
import { SubjectComplianceCard } from '@/features/admin-memory/components/subject-compliance-card';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

export default function MemoryCompliancePage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  return (
    <AdminMemoryShell>
      <div className="flex flex-col gap-6">
        <ComplianceDashboardCard projectId={projectId} />
        <CompliancePacksTab projectId={projectId} />
        <SecretGrantsCard projectId={projectId} />
        <SubjectComplianceCard projectId={projectId} />
      </div>
    </AdminMemoryShell>
  );
}
