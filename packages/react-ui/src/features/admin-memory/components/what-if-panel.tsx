import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { AlertTriangle, FlaskConical, Info } from 'lucide-react';
import { useState } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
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
import {
  predictionOpsApi,
  WhatIfResult,
} from '@/features/admin-memory/lib/calibration-api';

type Props = { projectId: string };

/**
 * Counterfactual prediction — "what would change if X happened?"
 *
 * **The verdict sentence is the output; the delta is supporting detail.**
 *
 * That inversion is deliberate and is the whole design of this panel. A
 * counterfactual here is ASSOCIATIONAL, not causal: it reports how the estimate
 * responds to added data, which equals a causal effect only under assumptions
 * nobody has checked. A base-rate estimator will happily report that
 * hypothesizing three more purchases raises P(purchase) — arithmetic, not
 * evidence that causing them would help.
 *
 * Rendered as a headline number with a caveat underneath, that number gets
 * screenshotted into a deck and the caveat does not travel with it. Rendered as
 * a sentence, the qualification is inseparable from the claim. So the delta
 * appears only inside the sentence and in a secondary detail line, never as a
 * stat tile.
 *
 * The other case this has to get right is `distinguishable: false`, which since
 * cadence-aware scoring is the COMMON outcome for regular subjects — their
 * baseline is already near-certain, leaving no headroom. That is correct
 * behaviour, so it is styled as information rather than as a failed run.
 */
export function WhatIfPanel({ projectId }: Props) {
  const [subjectKind, setSubjectKind] = useState('contact');
  const [subjectExternalId, setSubjectExternalId] = useState('');
  const [targetEventType, setTargetEventType] = useState('');
  const [interventionEventType, setInterventionEventType] = useState('');
  const [occurrences, setOccurrences] = useState(1);
  const [horizonDays, setHorizonDays] = useState(30);
  const [result, setResult] = useState<WhatIfResult | null>(null);

  const run = useMutation({
    mutationFn: () =>
      predictionOpsApi.whatIf(projectId, {
        subject: { kind: subjectKind, externalId: subjectExternalId.trim() },
        targetEventType: targetEventType.trim(),
        interventionEventType: interventionEventType.trim(),
        // Spread the hypothesized occurrences over recent days rather than
        // stacking them all on today, which would model a burst rather than
        // the intervention most callers have in mind.
        interventionDaysAgo: Array.from({ length: occurrences }, (_, i) => i),
        horizonDays,
      }),
    onSuccess: setResult,
  });

  const canRun =
    subjectExternalId.trim().length > 0 &&
    interventionEventType.trim().length > 0 &&
    !run.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('What if…')}</CardTitle>
        <CardDescription>
          {t(
            'Splice hypothetical events into a subject’s history and re-run the same estimator, to see whether the prediction moves. Nothing is saved.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wi-kind">{t('Subject kind')}</Label>
            <Input
              id="wi-kind"
              value={subjectKind}
              onChange={(e) => setSubjectKind(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <Label htmlFor="wi-id">{t('Subject external id')}</Label>
            <Input
              id="wi-id"
              value={subjectExternalId}
              onChange={(e) => setSubjectExternalId(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wi-target">{t('Predicting')}</Label>
            <Input
              id="wi-target"
              value={targetEventType}
              onChange={(e) => setTargetEventType(e.target.value)}
              placeholder={t('any activity')}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wi-int">{t('If this happened')}</Label>
            <Input
              id="wi-int"
              value={interventionEventType}
              onChange={(e) => setInterventionEventType(e.target.value)}
              placeholder={t('e.g. reminder_sent')}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wi-n">{t('How many times')}</Label>
            <Input
              id="wi-n"
              type="number"
              min={1}
              max={100}
              value={occurrences}
              onChange={(e) => setOccurrences(Number(e.target.value))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wi-h">{t('Horizon (days)')}</Label>
            <Input
              id="wi-h"
              type="number"
              min={1}
              max={365}
              value={horizonDays}
              onChange={(e) => setHorizonDays(Number(e.target.value))}
            />
          </div>
        </div>

        <div>
          <Button onClick={() => run.mutate()} disabled={!canRun}>
            <FlaskConical className="mr-2 h-4 w-4" />
            {t('Run counterfactual')}
          </Button>
        </div>

        {run.isError && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              {(run.error as Error)?.message ?? t('What-if failed.')}
            </AlertDescription>
          </Alert>
        )}

        {result && (
          <div className="flex flex-col gap-3">
            {/* The verdict IS the result. It already contains the direction,
                the magnitude, whether the change is distinguishable, and the
                associational caveat — as one sentence, so none of those can be
                quoted away from the others. */}
            <Alert variant={result.usable ? 'default' : 'destructive'}>
              <Info className="h-4 w-4" />
              <AlertDescription className="leading-relaxed">
                {result.verdict}
              </AlertDescription>
            </Alert>

            {result.usable && (
              <div className="rounded-md border p-3 text-sm text-muted-foreground">
                <div className="mb-1 font-medium text-foreground">
                  {t('Supporting detail')}
                </div>
                <div className="tabular-nums">
                  {t('baseline {b} → counterfactual {c} (delta {d})', {
                    b: result.baseline?.probability.toFixed(3) ?? '—',
                    c: result.counterfactual?.probability.toFixed(3) ?? '—',
                    d: result.delta >= 0
                      ? `+${result.delta.toFixed(3)}`
                      : result.delta.toFixed(3),
                  })}
                </div>
                <div>
                  {t('{n} hypothetical event(s) spliced in; nothing saved.', {
                    n: result.hypotheticalEvents,
                  })}
                </div>
                {!result.distinguishable && (
                  <div className="mt-2">
                    {t(
                      'The intervals overlap, so this move is within the noise of the two estimates. For a subject on a regular cadence the baseline is often already near-certain, which leaves nothing for an intervention to add — that is a real answer, not a failed run.',
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
