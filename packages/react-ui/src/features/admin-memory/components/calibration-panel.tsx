import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  bucketMidpoint,
  CalibrationBucket,
  calibrationApi,
  expectedCalibrationError,
} from '@/features/admin-memory/lib/calibration-api';

const BUCKET_COUNT = 10;
const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Plain-language read on the ECE so a user doesn't need to know what "0.08"
 * means. These thresholds are the conventional rough bands for calibration.
 */
function eceVerdict(ece: number): { label: string; className: string } {
  if (ece < 0.05) return { label: t('Excellent'), className: 'text-emerald-600' };
  if (ece < 0.1) return { label: t('Well-calibrated'), className: 'text-emerald-600' };
  if (ece < 0.2) return { label: t('Some drift'), className: 'text-amber-600' };
  return { label: t('Needs calibration'), className: 'text-rose-600' };
}

type Point = {
  predicted: number;
  observed: number;
  n: number;
  lower: number;
  upper: number;
};

function ReliabilityTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: Point }> }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="font-medium text-foreground">
        {t('Predicted')} {pct(p.lower)}–{pct(p.upper)}
      </div>
      <div className="mt-1 text-muted-foreground">
        {t('Observed')}: <span className="font-medium text-foreground">{pct(p.observed)}</span>
      </div>
      <div className="text-muted-foreground">
        {t('Sample')}: <span className="font-medium text-foreground">{p.n}</span>
      </div>
    </div>
  );
}

export function CalibrationPanel({ projectId }: { projectId: string }) {
  const q = useQuery({
    queryKey: ['lattice-calibration', projectId, BUCKET_COUNT],
    queryFn: () => calibrationApi.get(projectId, { bucketCount: BUCKET_COUNT }),
  });

  const buckets: CalibrationBucket[] = q.data?.buckets ?? [];
  const scored = buckets.filter((b) => b.hasData && b.predictions > 0);
  const ece = expectedCalibrationError(buckets);
  const totalScored = scored.reduce((s, b) => s + b.predictions, 0);
  const points: Point[] = scored.map((b) => ({
    predicted: bucketMidpoint(b),
    observed: b.realizedHitRate,
    n: b.predictions,
    lower: b.lower,
    upper: b.upper,
  }));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold text-foreground">{t('Calibration')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t(
            'When a prediction says 80%, does it come true 80% of the time? A calibrated predictor tracks the diagonal — and shows its work.',
          )}
        </p>
      </div>

      {/* Headline stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t('Expected Calibration Error')}</CardDescription>
          </CardHeader>
          <CardContent>
            {q.isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : ece === null ? (
              <div className="text-2xl font-semibold text-muted-foreground">—</div>
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-semibold tabular-nums text-foreground">
                  {pct(ece)}
                </span>
                <span className={`text-sm font-medium ${eceVerdict(ece).className}`}>
                  {eceVerdict(ece).label}
                </span>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t('Scored predictions')}</CardDescription>
          </CardHeader>
          <CardContent>
            {q.isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-3xl font-semibold tabular-nums text-foreground">
                {totalScored.toLocaleString()}
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t('Active patterns')}</CardDescription>
          </CardHeader>
          <CardContent>
            {q.isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-3xl font-semibold tabular-nums text-foreground">
                {(q.data?.totalPatterns ?? 0).toLocaleString()}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Reliability diagram */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Reliability diagram')}</CardTitle>
          <CardDescription>
            {t(
              'Each point is a confidence band: x = what we predicted, y = what actually happened. On the dashed diagonal = perfectly calibrated. Below it = over-confident; above = under-confident. Marker size = sample count.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {q.isLoading ? (
            <Skeleton className="h-[320px] w-full" />
          ) : q.error ? (
            <p className="text-sm text-rose-600">{String((q.error as Error)?.message ?? q.error)}</p>
          ) : points.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {t(
                'No scored predictions yet. Calibration appears once predictions have been resolved against real outcomes.',
              )}
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={320}>
              <ScatterChart margin={{ top: 10, right: 16, bottom: 24, left: 8 }}>
                <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="predicted"
                  name={t('Predicted')}
                  domain={[0, 1]}
                  tickFormatter={pct}
                  tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                  label={{ value: t('Predicted confidence'), position: 'bottom', fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                />
                <YAxis
                  type="number"
                  dataKey="observed"
                  name={t('Observed')}
                  domain={[0, 1]}
                  tickFormatter={pct}
                  tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                  label={{ value: t('Observed rate'), angle: -90, position: 'insideLeft', fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                />
                <ZAxis type="number" dataKey="n" range={[60, 400]} name={t('Sample')} />
                {/* Perfect-calibration reference. */}
                <ReferenceLine
                  segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]}
                  stroke="hsl(var(--muted-foreground))"
                  strokeDasharray="5 5"
                  ifOverflow="extendDomain"
                />
                <Tooltip content={<ReliabilityTooltip />} cursor={{ strokeDasharray: '3 3' }} />
                <Scatter data={points} fill="hsl(var(--primary))" fillOpacity={0.8} />
              </ScatterChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Table view (accessibility + exactness) */}
      {scored.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('By confidence band')}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Band')}</TableHead>
                  <TableHead className="text-right">{t('Predictions')}</TableHead>
                  <TableHead className="text-right">{t('Hits')}</TableHead>
                  <TableHead className="text-right">{t('Observed')}</TableHead>
                  <TableHead className="text-right">{t('Gap')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scored.map((b) => {
                  const gap = b.realizedHitRate - bucketMidpoint(b);
                  return (
                    <TableRow key={`${b.lower}-${b.upper}`}>
                      <TableCell className="font-medium">
                        {pct(b.lower)}–{pct(b.upper)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{b.predictions}</TableCell>
                      <TableCell className="text-right tabular-nums">{b.hits}</TableCell>
                      <TableCell className="text-right tabular-nums">{pct(b.realizedHitRate)}</TableCell>
                      <TableCell
                        className={`text-right tabular-nums ${
                          Math.abs(gap) < 0.1 ? 'text-muted-foreground' : gap < 0 ? 'text-rose-600' : 'text-amber-600'
                        }`}
                      >
                        {gap >= 0 ? '+' : ''}
                        {pct(gap)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
