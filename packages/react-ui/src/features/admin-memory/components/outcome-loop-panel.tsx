import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  CheckCircle2,
  CircleSlash,
  Repeat,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatUtils } from '@/lib/utils';

import {
  outcomeLoopApi,
  type EffectivenessGroupBy,
  type EffectivenessRow,
  type OutcomeRow,
} from '../lib/outcome-loop-api';

const GROUP_BY_OPTIONS: { value: EffectivenessGroupBy; label: string }[] = [
  { value: 'action_type', label: 'Action type' },
  { value: 'decision_type', label: 'Decision type' },
  { value: 'policy', label: 'Policy' },
  { value: 'pattern_kind', label: 'Pattern kind' },
];

export function OutcomeLoopPanel({ projectId }: { projectId: string }) {
  const [groupBy, setGroupBy] = useState<EffectivenessGroupBy>('action_type');

  const effectiveness = useQuery({
    queryKey: ['lattice-effectiveness', projectId, groupBy],
    queryFn: () => outcomeLoopApi.effectiveness(projectId, { groupBy, minSupport: 1 }),
  });

  const outcomes = useQuery({
    queryKey: ['lattice-outcomes', projectId],
    queryFn: () => outcomeLoopApi.outcomes(projectId, { limit: 100 }),
  });

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Repeat className="size-4" />
            {t('Outcome loop')}
          </CardTitle>
          <CardDescription>
            {t(
              'Decisions your agents make (informed by patterns & predictions) are matched against their realized outcomes, and every outcome is folded back into the calibrated confidence of the patterns that informed it. This is the closed-loop learning surface.',
            )}
          </CardDescription>
        </CardHeader>
      </Card>

      <EffectivenessCard
        loading={effectiveness.isLoading}
        error={effectiveness.error as Error | null}
        rows={effectiveness.data?.rows ?? []}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
      />

      <RecentOutcomesCard
        loading={outcomes.isLoading}
        error={outcomes.error as Error | null}
        rows={outcomes.data?.outcomes ?? []}
      />
    </div>
  );
}

function EffectivenessCard({
  loading,
  error,
  rows,
  groupBy,
  onGroupByChange,
}: {
  loading: boolean;
  error: Error | null;
  rows: EffectivenessRow[];
  groupBy: EffectivenessGroupBy;
  onGroupByChange: (v: EffectivenessGroupBy) => void;
}) {
  const sorted = [...rows].sort((a, b) => b.successRate - a.successRate);
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="size-4" />
            {t('What worked')}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Label htmlFor="group-by" className="text-xs text-muted-foreground">
              {t('Group by')}
            </Label>
            <Select value={groupBy} onValueChange={(v) => onGroupByChange(v as EffectivenessGroupBy)}>
              <SelectTrigger id="group-by" className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROUP_BY_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {t(o.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid gap-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : error ? (
          <p className="text-sm text-rose-600">{String(error.message ?? error)}</p>
        ) : sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t(
              'No outcomes recorded yet. Once agents record decisions and their outcomes (POST /lattice/decisions and /lattice/outcomes), the effectiveness roll-up appears here.',
            )}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t(GROUP_BY_OPTIONS.find((o) => o.value === groupBy)?.label ?? 'Group')}</TableHead>
                <TableHead className="text-right">{t('Support')}</TableHead>
                <TableHead className="text-right">{t('Success rate')}</TableHead>
                <TableHead className="text-right">{t('Avg reward')}</TableHead>
                <TableHead className="text-right">{t('Confidence')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((r) => (
                <TableRow key={r.groupKey}>
                  <TableCell className="font-mono text-xs">{r.groupKey || '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.n}</TableCell>
                  <TableCell className="text-right">
                    <SuccessRateBadge rate={r.successRate} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.avgReward.toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {Math.round(r.confidence * 100)}%
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function SuccessRateBadge({ rate }: { rate: number }) {
  const pct = Math.round(rate * 100);
  const variant = rate >= 0.66 ? 'default' : rate >= 0.33 ? 'outline' : 'destructive';
  return (
    <Badge variant={variant} className="tabular-nums">
      {pct}%
    </Badge>
  );
}

function RecentOutcomesCard({
  loading,
  error,
  rows,
}: {
  loading: boolean;
  error: Error | null;
  rows: OutcomeRow[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Target className="size-4" />
          {t('Recent outcomes')}
          {rows.length > 0 && (
            <Badge variant="outline" className="ml-auto">
              {rows.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid gap-2">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : error ? (
          <p className="text-sm text-rose-600">{String(error.message ?? error)}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('No outcomes recorded yet.')}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Subject')}</TableHead>
                <TableHead>{t('Decision / action')}</TableHead>
                <TableHead>{t('Outcome')}</TableHead>
                <TableHead>{t('Result')}</TableHead>
                <TableHead className="text-right">{t('Reward')}</TableHead>
                <TableHead className="text-right">{t('Realized')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((o) => (
                <TableRow key={o.outcomeId}>
                  <TableCell className="font-mono text-xs">
                    {o.subject ? `${o.subject.kind}/${o.subject.externalId}` : '—'}
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex flex-col">
                      <span>{o.decisionType || '—'}</span>
                      {o.actionType && (
                        <span className="text-muted-foreground font-mono">{o.actionType}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs font-mono text-muted-foreground">
                    {o.outcomeType || '—'}
                  </TableCell>
                  <TableCell>
                    <ResultBadge result={o.result} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {o.reward.toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">
                    {o.realizedAt ? formatUtils.formatDate(new Date(o.realizedAt)) : '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function ResultBadge({ result }: { result: string }) {
  const normalized = result.toLowerCase();
  if (normalized === 'success') {
    return (
      <Badge variant="default" className="gap-1">
        <CheckCircle2 className="size-3" />
        {t('success')}
      </Badge>
    );
  }
  if (normalized === 'failure' || normalized === 'failed') {
    return (
      <Badge variant="destructive" className="gap-1">
        <XCircle className="size-3" />
        {t('failure')}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1">
      <CircleSlash className="size-3" />
      {result || t('unknown')}
    </Badge>
  );
}
