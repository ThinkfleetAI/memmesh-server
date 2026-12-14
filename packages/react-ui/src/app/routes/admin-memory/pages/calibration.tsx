import { BacktestPanel } from '@/features/admin-memory/components/backtest-panel';
import { CalibrationPanel } from '@/features/admin-memory/components/calibration-panel';
import { CalibrationTrendPanel } from '@/features/admin-memory/components/calibration-trend-panel';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

export default function MemoryCalibrationPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  return (
    <AdminMemoryShell>
      <div className="flex flex-col gap-6">
        <CalibrationPanel projectId={project.id} />
        <CalibrationTrendPanel projectId={project.id} />
        {/* The two panels above read calibration; this one is the only thing
            that creates it. Placed last so the page reads as
            "here is your calibration → here is how to get more of it". */}
        <BacktestPanel projectId={project.id} />
      </div>
    </AdminMemoryShell>
  );
}
