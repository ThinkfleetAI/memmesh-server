import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Lightbulb, Loader2, Sparkles } from 'lucide-react';
import React from 'react';
import { toast } from 'sonner';

import { MemoryItemType } from '@activepieces/shared';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminMemoryApi } from '@/features/admin-memory/lib/admin-memory-api';
import {
  memorySotaApi,
  type SynthesizedInsight,
} from '@/features/admin-memory/lib/memory-sota-api';

const INSIGHTS_KEY = ['admin-memory-insights-list'];

/**
 * Insights panel — surfaces the engine's reflection layer to the customer.
 *
 * Lists the synthesized "insight" memories (kind=insight) and offers a
 * "Synthesize" action that runs Reflect over the project's recent confirmed
 * memories to produce new higher-order insights, each provenanced back to the
 * source memories it draws on.
 */
export function InsightsPanel({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();

  const existing = useQuery({
    queryKey: [...INSIGHTS_KEY, projectId],
    queryFn: () =>
      adminMemoryApi.list(projectId, {
        type: MemoryItemType.INSIGHT,
        limit: 50,
      }),
  });

  const synthesize = useMutation({
    mutationFn: () =>
      memorySotaApi.reflect(projectId, { maxInsights: 5, dryRun: false }),
    onSuccess: (res) => {
      if (res.insights.length === 0) {
        toast.info(t('No new insights — nothing conclusive to synthesize yet.'));
      } else {
        toast.success(
          t('Synthesized {count} insight(s)', { count: res.insights.length }),
        );
      }
      queryClient.invalidateQueries({ queryKey: [...INSIGHTS_KEY, projectId] });
    },
    onError: () => toast.error(t('Could not synthesize insights.')),
  });

  const items = existing.data ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="size-4 text-primary" />
            {t('Insights')}
          </CardTitle>
          <CardDescription>
            {t(
              'Higher-order patterns the engine synthesized from multiple memories.',
            )}
          </CardDescription>
        </div>
        <Button
          size="sm"
          onClick={() => synthesize.mutate()}
          disabled={synthesize.isPending}
        >
          {synthesize.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Sparkles className="size-4" />
          )}
          {t('Synthesize')}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {existing.isLoading && (
          <>
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </>
        )}
        {!existing.isLoading && items.length === 0 && (
          <p className="text-sm text-muted-foreground py-6 text-center">
            {t(
              'No insights yet. Click Synthesize to generate them from recent memories.',
            )}
          </p>
        )}
        {items.map((m) => {
          const meta = (m.metadata ?? {}) as {
            sourceIds?: string[];
            confidence?: number;
          };
          const insight: SynthesizedInsight = {
            id: m.id,
            content: m.content,
            sourceIds: meta.sourceIds ?? [],
            confidence: meta.confidence ?? m.confidence ?? 0,
          };
          return <InsightCard key={m.id} insight={insight} />;
        })}
      </CardContent>
    </Card>
  );
}

function InsightCard({ insight }: { insight: SynthesizedInsight }) {
  const pct = Math.round((insight.confidence ?? 0) * 100);
  return (
    <div className="rounded-md border bg-muted/40 p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-foreground">{insight.content}</p>
        <Badge variant="outline" className="shrink-0 tabular-nums">
          {pct}%
        </Badge>
      </div>
      {insight.sourceIds.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {t('Based on {count} source memories', {
            count: insight.sourceIds.length,
          })}
        </p>
      )}
    </div>
  );
}
