import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { type ClawdbotMemoryItem } from '@activepieces/shared';
import { adminMemoryApi } from '@/features/admin-memory/lib/admin-memory-api';

import { MemoryDetailDialog } from './memory-detail-dialog';

/**
 * Auto-surfaced insights — the "break points" the user wants pinned
 * at the top of the dashboard. v1 sources:
 *
 *   - Subjects with the most recent activity (engagement spikes)
 *   - Memories that hit pending-review status (flagged signals)
 *   - Stale subjects (nothing in last 14d) — early warning of churn
 *
 * Phase 2: pull from listAlertFires() for any project alerts that
 * fired recently, plus declining_engagement + trending patterns.
 * Phase 3: cohort-aware "people like X are now doing Y" alerts.
 */
export function InsightsFeed({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const [selectedMemory, setSelectedMemory] =
    useState<ClawdbotMemoryItem | null>(null);

  // Insights are now aggregated server-side over the ENTIRE corpus (any
  // subject kind), not derived client-side from a 200-memory sample.
  const insights = useQuery({
    queryKey: ['memory-subject-insights', projectId],
    queryFn: () => adminMemoryApi.subjectInsights(projectId),
  });

  const pending = useQuery({
    queryKey: ['memory-pending', projectId],
    queryFn: () =>
      adminMemoryApi.listReview(projectId, { limit: 10 }),
  });

  if (insights.isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  const pendingMemories = pending.data ?? [];

  const recentlyActive = insights.data?.recentlyActive.subjects ?? [];
  const recentlyActiveCount = insights.data?.recentlyActive.count ?? 0;
  const stale = insights.data?.goingQuiet.subjects ?? [];
  const staleCount = insights.data?.goingQuiet.count ?? 0;
  const highImportance = insights.data?.highImportance.subjects ?? [];

  const openSubject = (kind: string, externalId: string) => {
    navigate(
      `/projects/${routeProjectId}/memory/subjects/${encodeURIComponent(kind)}/${encodeURIComponent(externalId)}`,
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <AlertCircle className="size-4 text-primary" />
        <h2 className="font-medium">{t('Insights')}</h2>
      </div>
      {pendingMemories.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <AlertCircle className="size-4 text-amber-600" />
              {t('Memories awaiting review')}
              <Badge variant="outline" className="text-xs ml-1">
                {pendingMemories.length}
              </Badge>
            </CardTitle>
            <div className="text-xs text-muted-foreground">
              {t('Click any item to approve, reject, or edit.')}
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="flex flex-col gap-1">
              {pendingMemories.slice(0, 5).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setSelectedMemory(m)}
                  className="flex flex-col items-start gap-1 py-2 px-2 -mx-2 rounded hover:bg-accent transition-colors text-left"
                >
                  <div className="flex items-center gap-2 text-xs">
                    <Badge variant="outline" className="font-mono">
                      {m.type}
                    </Badge>
                    {m.category && (
                      <Badge variant="outline" className="text-xs">
                        {m.category}
                      </Badge>
                    )}
                    <span className="text-muted-foreground">
                      imp {m.importance.toFixed(1)}
                    </span>
                  </div>
                  <div className="text-sm line-clamp-2">{m.content}</div>
                </button>
              ))}
              {pendingMemories.length > 5 && (
                <div className="text-xs text-muted-foreground pt-1">
                  {`+${pendingMemories.length - 5} more pending`}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <InsightCard
          icon={<TrendingUp className="size-4 text-green-600" />}
          title={t('Recently active')}
          subtitle={`${recentlyActiveCount} subject(s) in the last 7d`}
          items={recentlyActive.slice(0, 5).map((s) => ({
            label: s.externalId,
            badge: `${s.memoryCount} mem.`,
            onClick: () => openSubject(s.kind, s.externalId),
          }))}
          emptyText={t('No active subjects in the last 7 days.')}
        />
        <InsightCard
          icon={<TrendingDown className="size-4 text-amber-600" />}
          title={t('Going quiet')}
          subtitle={`${staleCount} subject(s) silent 14d+`}
          items={stale.slice(0, 5).map((s) => ({
            label: s.externalId,
            badge: formatRelative(s.lastSeen),
            onClick: () => openSubject(s.kind, s.externalId),
          }))}
          emptyText={t('No subjects have gone quiet yet.')}
        />
        <InsightCard
          icon={<AlertTriangle className="size-4 text-blue-600" />}
          title={t('High importance')}
          subtitle={t('Subjects whose memories carry the highest importance signal')}
          items={highImportance.map((s) => ({
            label: s.externalId,
            badge: `imp ${s.avgImportance.toFixed(1)}`,
            onClick: () => openSubject(s.kind, s.externalId),
          }))}
          emptyText={t('No subjects loaded yet.')}
        />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Bell className="size-3" />
          {t('Want webhook notifications when these fire? Set them up on the Triggers page.')}
        </span>
        <Button
          variant="link"
          size="sm"
          className="text-xs"
          onClick={() => navigate(`/projects/${routeProjectId}/triggers`)}
        >
          {t('Go to Triggers')} <ArrowRight className="size-3" />
        </Button>
      </div>
      <MemoryDetailDialog
        memory={selectedMemory}
        open={!!selectedMemory}
        onOpenChange={(open) => {
          if (!open) setSelectedMemory(null);
        }}
      />
    </div>
  );
}

function InsightCard({
  icon,
  title,
  subtitle,
  items,
  emptyText,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  items: { label: string; badge: string; onClick: () => void }[];
  emptyText: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          {icon}
          {title}
        </CardTitle>
        <div className="text-xs text-muted-foreground">{subtitle}</div>
      </CardHeader>
      <CardContent className="pt-0">
        {items.length === 0 ? (
          <div className="text-xs text-muted-foreground py-2">{emptyText}</div>
        ) : (
          <div className="flex flex-col gap-1">
            {items.map((it) => (
              <button
                key={it.label}
                onClick={it.onClick}
                className="flex items-center justify-between gap-2 text-sm py-1.5 px-2 -mx-2 rounded hover:bg-accent transition-colors text-left"
              >
                <span className="truncate font-mono text-xs">{it.label}</span>
                <Badge variant="outline" className="text-xs whitespace-nowrap">
                  {it.badge}
                </Badge>
              </button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function formatRelative(iso: string): string {
  const diff = Date.now() - Date.parse(iso);
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  if (days < 1) return t('today') as string;
  if (days === 1) return '1d ago';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}
