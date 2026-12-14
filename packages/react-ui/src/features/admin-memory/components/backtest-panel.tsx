import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { AlertTriangle, Play, Info } from 'lucide-react';
import { useState } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  BacktestResult,
  predictionOpsApi,
} from '@/features/admin-memory/lib/calibration-api';

type Props = { projectId: string };

/**
 * Seed calibration by replaying the predictor over history a subject already
 * has.
 *
 * The panels beside this one READ calibration. Nothing in the console could
 * CREATE it: a live prediction yields one calibration sample per horizon, so at
 * a 30-day horizon the 19 samples conformal needs are eighteen months away, and
 * until then every prediction honestly reports an "assumed" interval. This runs
 * the same predictor over the past — leak-free, since at each cut point the
 * estimator sees only what was known then — and writes the resolved pairs to
 * the ledger.
 *
 * Deliberately defaults to a DRY RUN. Seeing what a run would produce is the
 * sane first move on a subject nobody has backtested, and persisting is a
 * decision rather than a side effect of clicking.
 */
export function BacktestPanel({ projectId }: Props) {
  const [subjectKind, setSubjectKind] = useState('contact');
  const [subjectExternalId, setSubjectExternalId] = useState('');
  const [eventType, setEventType] = useState('');
  const [horizonDays, setHorizonDays] = useState(7);
  const [lookbackDays, setLookbackDays] = useState(90);
  const [cutPoints, setCutPoints] = useState(20);
  const [persist, setPersist] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);

  const run = useMutation({
    mutationFn: () =>
      predictionOpsApi.backtest(projectId, {
        subject: { kind: subjectKind, externalId: subjectExternalId.trim() },
        eventType: eventType.trim(),
        horizonDays,
        lookbackDays,
        cutPoints,
        persist,
      }),
    onSuccess: setResult,
  });

  const canRun = subjectExternalId.trim().length > 0 && !run.isPending;
  // A refusal is a complete answer, not an error — the engine declines rather
  // than scoring a confident number off one or two samples.
  const refused = result?.refusalReason ? result.refusalReason : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {t('Seed calibration (backtest)')}
        </CardTitle>
        <CardDescription>
          {t(
            'Replay the predictor over a subject’s own history and score it. Predictions made live produce one calibration sample per horizon, so replaying history is how calibration gets enough evidence to state a coverage guarantee at all.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bt-kind">{t('Subject kind')}</Label>
            <Input
              id="bt-kind"
              value={subjectKind}
              onChange={(e) => setSubjectKind(e.target.value)}
              placeholder="contact"
            />
          </div>
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <Label htmlFor="bt-id">{t('Subject external id')}</Label>
            <Input
              id="bt-id"
              value={subjectExternalId}
              onChange={(e) => setSubjectExternalId(e.target.value)}
              placeholder={t('the subject’s id in your system')}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bt-event">{t('Event type')}</Label>
            <Input
              id="bt-event"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              placeholder={t('any activity')}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bt-horizon">{t('Horizon (days)')}</Label>
            <Input
              id="bt-horizon"
              type="number"
              min={1}
              max={365}
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bt-lookback">{t('Lookback (days)')}</Label>
            <Input
              id="bt-lookback"
              type="number"
              min={1}
              max={3650}
              value={lookbackDays}
              onChange={(e) => setLookbackDays(Number(e.target.value))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bt-cuts">{t('Cut points')}</Label>
            <Input
              id="bt-cuts"
              type="number"
              min={2}
              max={500}
              value={cutPoints}
              onChange={(e) => setCutPoints(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-md border p-3">
          <div className="flex flex-col">
            <Label htmlFor="bt-persist" className="cursor-pointer">
              {t('Write results to the calibration ledger')}
            </Label>
            <span className="text-xs text-muted-foreground">
              {t(
                'Off = dry run. On, the scored pairs become the evidence conformal uses. Re-running overwrites rather than doubling, so the same run twice does not inflate confidence.',
              )}
            </span>
          </div>
          <Switch
            id="bt-persist"
            checked={persist}
            onCheckedChange={setPersist}
          />
        </div>

        <div>
          <Button onClick={() => run.mutate()} disabled={!canRun}>
            <Play className="mr-2 h-4 w-4" />
            {persist ? t('Run and persist') : t('Dry run')}
          </Button>
        </div>

        {run.isError && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              {(run.error as Error)?.message ?? t('Backtest failed.')}
            </AlertDescription>
          </Alert>
        )}

        {refused && (
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              <span className="font-medium">{t('Not scored: ')}</span>
              {refused}
            </AlertDescription>
          </Alert>
        )}

        {result && !refused && (
          <div className="flex flex-col gap-3 rounded-md border p-4">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Metric
                label={t('ECE')}
                value={result.ece.toFixed(3)}
                hint={t('0 is perfectly calibrated')}
              />
              <Metric label={t('Brier')} value={result.brier.toFixed(3)} />
              <Metric
                label={t('Scored')}
                value={`${result.predictionsMade}`}
                hint={t('{n} abstained', {
                  n: result.abstentions,
                })}
              />
              <Metric
                label={t('Coverage')}
                value={`${Math.round(result.coverage * 100)}%`}
                hint={t('how often it could answer')}
              />
            </div>

            {/* An error rate is only as meaningful as the sample behind it. */}
            {result.predictionsMade < 19 && (
              <Alert>
                <Info className="h-4 w-4" />
                <AlertDescription>
                  {t(
                    'Fewer than 19 scored predictions. Conformal cannot state a 95% coverage guarantee below that, so predictions will keep reporting an assumed interval until more subjects are backtested — calibration pools across subjects for the same target.',
                  )}
                </AlertDescription>
              </Alert>
            )}

            {persist ? (
              <div className="text-sm">
                <Badge variant="default">{t('Persisted')}</Badge>{' '}
                <span className="text-muted-foreground">
                  {t('{n} resolved pairs written to the ledger.', {
                    n: result.persisted,
                  })}
                </span>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">
                {t(
                  'Dry run — nothing was written. Enable the switch above to make these results count toward calibration.',
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col">
      <span className="text-xs uppercase text-muted-foreground">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}
