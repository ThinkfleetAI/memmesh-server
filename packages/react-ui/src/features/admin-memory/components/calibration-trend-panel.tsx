import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  CalibrationTrendWindow,
  calibrationApi,
} from '@/features/admin-memory/lib/calibration-api';
import { brainsHooks } from '@/features/brains/lib/brains-hooks';

const ALL_BRAINS = '__all__';
const WINDOW_DAYS = 7;
const pct = (v: number | null) =>
  v === null ? '—' : `${Math.round(v * 100)}%`;

/** Short axis label for a window, e.g. "Aug 3". */
function windowLabel(w: CalibrationTrendWindow): string {
  return new Date(w.periodStart).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

type ChartRow = {
  label: string;
  ece: number | null;
  brier: number | null;
  n: number;
};

function TrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartRow }>;
}) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="font-medium text-foreground">{r.label}</div>
      <div className="mt-1 text-muted-foreground">
        {t('Calibration error')}:{' '}
        <span className="font-medium text-foreground">{pct(r.ece)}</span>
      </div>
      <div className="text-muted-foreground">
        {t('Brier')}:{' '}
        <span className="font-medium text-foreground">
          {r.brier === null ? '—' : r.brier.toFixed(3)}
        </span>
      </div>
      <div className="text-muted-foreground">
        {t('Scored')}:{' '}
        <span className="font-medium text-foreground">{r.n}</span>
      </div>
    </div>
  );
}

/**
 * Track record: is our calibration IMPROVING as outcomes resolve? Reads the
 * derivative of the reliability diagram — ECE per week from the durable ledger.
 * A downward line is the visible proof the flywheel works: the engine re-fits on
 * its own resolved (prediction → outcome) pairs and gets more honest over time.
 */
export function CalibrationTrendPanel({ projectId }: { projectId: string }) {
  const [brainId, setBrainId] = useState<string>(ALL_BRAINS);
  const brainsQuery = brainsHooks.useList(projectId);
  const brains = brainsQuery.data?.data ?? [];

  const scopedBrainId = brainId === ALL_BRAINS ? undefined : brainId;
  const q = useQuery({
    queryKey: ['calibration-trend', projectId, scopedBrainId, WINDOW_DAYS],
    queryFn: () =>
      calibrationApi.trend(projectId, {
        brainId: scopedBrainId,
        windowDays: WINDOW_DAYS,
      }),
  });

  const windows = q.data?.windows ?? [];
  const rows: ChartRow[] = windows.map((w) => ({
    label: windowLabel(w),
    ece: w.ece,
    brier: w.brier,
    n: w.n,
  }));
  const overall = q.data?.overall;

  // Improvement = first scored window's ECE vs the last. Down is good.
  const scored = windows.filter(
    (w) => w.ece !== null,
  ) as (CalibrationTrendWindow & {
    ece: number;
  })[];
  const delta =
    scored.length >= 2 ? scored[scored.length - 1].ece - scored[0].ece : null;

  const trend =
    delta === null
      ? null
      : delta < -0.005
      ? {
          Icon: TrendingDown,
          label: t('Improving'),
          className: 'text-emerald-600',
        }
      : delta > 0.005
      ? { Icon: TrendingUp, label: t('Regressing'), className: 'text-rose-600' }
      : { Icon: Minus, label: t('Steady'), className: 'text-muted-foreground' };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">{t('Track record')}</CardTitle>
            <CardDescription>
              {t(
                'Calibration error over time, from resolved predictions. Lower is better — a falling line means our confidence is getting more honest as outcomes come in.',
              )}
            </CardDescription>
          </div>
          {brains.length > 0 && (
            <Select value={brainId} onValueChange={setBrainId}>
              <SelectTrigger className="h-8 w-[180px] text-sm">
                <SelectValue placeholder={t('All brains')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_BRAINS}>{t('All brains')}</SelectItem>
                {brains.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {/* Headline: overall ECE + trend direction + sample */}
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tabular-nums text-foreground">
              {q.isLoading ? '—' : pct(overall?.ece ?? null)}
            </span>
            <span className="text-sm text-muted-foreground">
              {t('overall calibration error')}
            </span>
          </div>
          {trend && (
            <span
              className={`flex items-center gap-1 text-sm font-medium ${trend.className}`}
            >
              <trend.Icon className="h-4 w-4" aria-hidden />
              {trend.label}
            </span>
          )}
          <span className="text-sm text-muted-foreground">
            {t('Brier')}{' '}
            <span className="font-medium tabular-nums text-foreground">
              {overall?.brier == null ? '—' : overall.brier.toFixed(3)}
            </span>
            {' · '}
            {(overall?.n ?? 0).toLocaleString()} {t('scored')}
          </span>
        </div>

        {q.isLoading ? (
          <Skeleton className="h-[260px] w-full" />
        ) : q.error ? (
          <p className="text-sm text-rose-600">
            {String((q.error as Error)?.message ?? q.error)}
          </p>
        ) : scored.length < 2 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {t(
              'Not enough resolved predictions yet to chart a trend. A point appears each week once predictions resolve against real outcomes.',
            )}
          </p>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart
              data={rows}
              margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
            >
              <CartesianGrid
                stroke="hsl(var(--border))"
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
              />
              <YAxis
                domain={[0, 'auto']}
                tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                width={44}
              />
              <Tooltip
                content={<TrendTooltip />}
                cursor={{ strokeDasharray: '3 3' }}
              />
              <Line
                type="monotone"
                dataKey="ece"
                name={t('Calibration error')}
                stroke="hsl(var(--primary))"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
