import { PredictionsTab } from '@/features/admin-memory/components/predictions-tab';
import { WhatIfPanel } from '@/features/admin-memory/components/what-if-panel';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

export default function MemoryPredictionsPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <AdminMemoryShell>
      <div className="flex flex-col gap-6">
        <PredictionsTab projectId={project.id} />
        {/* "What will happen" and "what would change it" are the same question
            asked twice, so the counterfactual sits under the predictions it
            perturbs rather than on a page of its own. */}
        <WhatIfPanel projectId={project.id} />
      </div>
    </AdminMemoryShell>
  );
}
