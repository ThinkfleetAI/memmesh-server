import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { TrendingUp } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

import { outcomeLoopApi } from '../lib/outcome-loop-api';

/**
 * Value / ROI headline off the outcome loop — the "what is memory doing for me"
 * answer that justifies the subscription: how effective the memory-informed
 * decisions actually were (recorded outcomes → success rate), plus the
 * top-performing action groups. Complements the dedicated Outcome Loop page.
 */
export function ValueSummaryCard({ projectId }: { projectId: string }) {
  const eff = useQuery({
    queryKey: ['effectiveness-summary', projectId],
    queryFn: () => outcomeLoopApi.effectiveness(projectId, { minSupport: 1 }),
  });

  const rows = eff.data?.rows ?? [];
  const totalOutcomes = rows.reduce((sum, r) => sum + r.n, 0);
  const weightedSuccess =
    totalOutcomes > 0
      ? rows.reduce((sum, r) => sum + r.successRate * r.n, 0) / totalOutcomes
      : 0;
  const top = [...rows].sort((a, b) => b.successRate - a.successRate).slice(0, 5);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <TrendingUp className="size-4" />
          {t('Value from memory')}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {eff.isLoading ? (
          <Skeleton className="h-24" />
        ) : totalOutcomes === 0 ? (
          <div className="text-sm text-muted-foreground">
            {t(
              'No recorded outcomes yet — as decisions informed by memory get their outcomes recorded, their success rate shows here.',
            )}
          </div>
        ) : (
          <>
            <div className="flex gap-8 mb-4">
              <div>
                <div className="text-2xl font-semibold">
                  {Math.round(weightedSuccess * 100)}%
                </div>
                <div className="text-xs text-muted-foreground">
                  {t('overall success rate')}
                </div>
              </div>
              <div>
                <div className="text-2xl font-semibold">
                  {totalOutcomes.toLocaleString()}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t('recorded outcomes')}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              {top.map((r) => (
                <div
                  key={r.groupKey}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="truncate">{r.groupKey}</span>
                  <Badge variant="outline" className="text-xs shrink-0">
                    {Math.round(r.successRate * 100)}% · n={r.n}
                  </Badge>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
