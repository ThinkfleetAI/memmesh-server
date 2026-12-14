import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Activity, Brain, ShieldCheck, Sparkles, TrendingUp, Users } from 'lucide-react';
import React from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminMemoryApi } from '@/features/admin-memory/lib/admin-memory-api';
import { compliancePacksApi } from '@/features/admin-memory/lib/compliance-packs-api';

import { deriveSubjectsFromMemories } from '../lib/dashboard-derive';

/**
 * Top strip of the dashboard — 4 KPI cards that summarize the
 * project's memory state at a glance. Numbers pull from existing
 * endpoints; nothing here is computed in the UI beyond what's
 * already on the wire.
 */
export function StatsStrip({ projectId }: { projectId: string }) {
  const stats = useQuery({
    queryKey: ['memory-stats', projectId],
    queryFn: () => adminMemoryApi.getStats(projectId),
  });

  const recent = useQuery({
    queryKey: ['memory-recent-for-subjects', projectId],
    queryFn: () => adminMemoryApi.list(projectId, { limit: 200 }),
  });

  const packs = useQuery({
    queryKey: ['memory-active-packs', projectId],
    queryFn: () => compliancePacksApi.listEnabledForProject(projectId),
  });

  const subjects =
    recent.data ? deriveSubjectsFromMemories(recent.data) : null;

  // Vector-index coverage: share of the corpus that's semantically searchable.
  const coverage =
    stats.data && stats.data.total > 0
      ? Math.round((stats.data.withEmbedding / stats.data.total) * 100)
      : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <Tile
        icon={<Brain className="size-4" />}
        label={t('Total memories')}
        value={stats.data?.total}
        loading={stats.isLoading}
      />
      <Tile
        icon={<Users className="size-4" />}
        label={t('Active subjects')}
        value={subjects?.length}
        loading={recent.isLoading}
        hint={subjects ? t('last 200 memories') : undefined}
      />
      <Tile
        icon={<Activity className="size-4" />}
        label={t('Pending review')}
        value={stats.data?.pendingReview}
        loading={stats.isLoading}
      />
      <Tile
        icon={<ShieldCheck className="size-4" />}
        label={t('Active packs')}
        value={packs.data?.filter((p) => p.enabled).length ?? 0}
        loading={packs.isLoading}
      />
      <Tile
        icon={<Sparkles className="size-4" />}
        label={t('Semantically indexed')}
        value={stats.data ? coverage : undefined}
        suffix="%"
        loading={stats.isLoading}
        hint={
          stats.data && stats.data.withoutEmbedding > 0
            ? `${stats.data.withoutEmbedding} ${t('awaiting embedding')}`
            : undefined
        }
      />
      <Tile
        icon={<TrendingUp className="size-4" />}
        label={t('Behavior patterns')}
        value={stats.data?.patternCount}
        loading={stats.isLoading}
      />
    </div>
  );
}

function Tile({
  icon,
  label,
  value,
  loading,
  hint,
  suffix,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | undefined;
  loading: boolean;
  hint?: string;
  suffix?: string;
}) {
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1.5">
          {icon}
          <span>{label}</span>
        </div>
        {loading ? (
          <Skeleton className="h-7 w-20" />
        ) : (
          <div className="text-2xl font-semibold">
            {value ?? 0}
            {suffix}
          </div>
        )}
        {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
      </CardContent>
    </Card>
  );
}
