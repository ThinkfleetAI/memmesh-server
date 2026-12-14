import { t } from 'i18next';
import { Brain, Database, Network, Sparkles } from 'lucide-react';

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';

import { AdminMemoryShell } from '../shell';

// The engine exposes richer telemetry (byType breakdown, embedding model/dim,
// per-day add/retrieval events) but there is no dedicated `engine-stats`
// endpoint yet. We render what the existing `/admin/memory/stats` payload
// gives us (totals, byScope, byStatus, embedding coverage, pattern count).
//
// TODO: add a `GET /admin/memory/engine-stats` endpoint + `useEngineStats`
//   hook to surface byType, embeddingModel, embeddingDim.
// TODO: time-series once add/retrieval events are tracked (no per-day history
//   exists yet).

function BarBreakdown({
  data,
}: {
  data: [string, number][];
}) {
  const max = Math.max(...data.map(([, v]) => v), 1);
  return (
    <div className="space-y-3">
      {data.map(([label, count]) => (
        <div key={label}>
          <div className="flex justify-between text-sm mb-1">
            <span className="capitalize">{label}</span>
            <span className="font-medium">{count}</span>
          </div>
          <div className="h-2 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all"
              style={{ width: `${(count / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function MemoryActivityPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const { data: stats, isLoading } = adminMemoryHooks.useStats(project.id);

  if (isLoading) {
    return (
      <AdminMemoryShell>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </AdminMemoryShell>
    );
  }

  if (!stats) {
    return (
      <AdminMemoryShell>
        <p className="text-sm text-muted-foreground">
          {t('No engine statistics available.')}
        </p>
      </AdminMemoryShell>
    );
  }

  const embeddingTotal = stats.withEmbedding + stats.withoutEmbedding;
  const embeddingPct =
    embeddingTotal > 0
      ? Math.round((stats.withEmbedding / embeddingTotal) * 100)
      : 0;

  const kpis = [
    {
      title: t('Total Items'),
      value: stats.total,
      icon: <Brain className="size-4 text-muted-foreground" />,
    },
    {
      title: t('Vectorized'),
      value: `${embeddingPct}%`,
      icon: <Database className="size-4 text-muted-foreground" />,
      sub: t('{n} with embeddings', { n: stats.withEmbedding }),
    },
    {
      title: t('Without Embedding'),
      value: stats.withoutEmbedding,
      icon: <Database className="size-4 text-orange-500" />,
    },
    {
      title: t('Patterns'),
      value: stats.patternCount,
      icon: <Sparkles className="size-4 text-muted-foreground" />,
    },
  ];

  const scopeData = Object.entries(stats.byScope).sort(([, a], [, b]) => b - a);
  const statusData = Object.entries(stats.byStatus).sort(
    ([, a], [, b]) => b - a,
  );

  return (
    <AdminMemoryShell>
      <div className="flex items-center gap-2 mb-4">
        <Network className="size-5" />
        <h2 className="text-lg font-semibold">{t('Engine Activity')}</h2>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {kpis.map((kpi) => (
          <Card key={kpi.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-medium">{kpi.title}</CardTitle>
              {kpi.icon}
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{kpi.value}</div>
              {kpi.sub && (
                <div className="text-xs text-muted-foreground mt-1">
                  {kpi.sub}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('Items by Scope')}</CardTitle>
          </CardHeader>
          <CardContent>
            <BarBreakdown data={scopeData} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('Items by Status')}</CardTitle>
          </CardHeader>
          <CardContent>
            <BarBreakdown data={statusData} />
          </CardContent>
        </Card>
      </div>

      {/* TODO: byType breakdown + embeddingModel/embeddingDim once the engine
          stats endpoint is exposed. TODO: time-series of adds/retrievals. */}
    </AdminMemoryShell>
  );
}
