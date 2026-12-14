import { t } from 'i18next';
import React from 'react';
import { useParams } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { InsightsFeed } from '@/features/memory-dashboard/components/insights-feed';
import { PatternsPanel } from '@/features/memory-dashboard/components/patterns-panel';
import { RecentMemoriesPanel } from '@/features/memory-dashboard/components/recent-memories-panel';
import { StatsStrip } from '@/features/memory-dashboard/components/stats-strip';
import { SubjectsPanel } from '@/features/memory-dashboard/components/subjects-panel';

/**
 * Memory Dashboard — the unified product surface that replaces the
 * old per-tab views (All Memories / Review Queue / Analytics /
 * Knowledge Graph / Predictions / Compliance).
 *
 * Layout:
 *   - Stats strip: 4 KPI tiles at the top
 *   - Insights feed: auto-surfaced "break points" (recently active,
 *     going-quiet, high-importance subjects)
 *   - Two-column grid: subjects list (left) + recent memories (right)
 *
 * Clicking a subject opens /memory/subjects/:kind/:externalId — that's
 * where drill-down lives (profile + patterns + predictions + cohort +
 * raw memories all in one place).
 *
 * Triggers for webhook notifications live on the separate
 * /triggers route — same project, different surface.
 */
export default function MemoryDashboardPage() {
  const { projectId } = useParams<{ projectId: string }>();
  if (!projectId) return null;

  return (
    <div className="container mx-auto py-6 px-4 max-w-7xl">
      <DashboardPageHeader
        title={t('Memory')}
        description={t(
          'Live view of subjects, patterns, predictions, and notable activity. Click any subject to drill down.',
        )}
      />

      <div className="flex flex-col gap-6 mt-6">
        <StatsStrip projectId={projectId} />
        <InsightsFeed projectId={projectId} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-[24rem]">
          <SubjectsPanel projectId={projectId} />
          <PatternsPanel projectId={projectId} />
        </div>
        <div className="grid grid-cols-1 gap-4 min-h-[24rem]">
          <RecentMemoriesPanel projectId={projectId} />
        </div>
      </div>
    </div>
  );
}
