import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { AlertTriangle, Search } from 'lucide-react';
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
import {
  MatchProceduresResult,
  predictionOpsApi,
} from '@/features/admin-memory/lib/calibration-api';

type Props = { projectId: string };

/**
 * Ask what a procedure library would actually do for a given task.
 *
 * Procedures carry a `whenToUse` trigger, and matching reads that trigger
 * rather than ranking by embedding similarity. That makes "will this fire?" a
 * question with a real answer — and an author has no other way to check it. A
 * procedure that never matches the tasks it was written for is invisible to
 * everyone: it sits in the library looking correct and simply never appears.
 *
 * The empty result is the important case and is rendered as a complete answer,
 * not an error. Matching abstains on purpose: an inapplicable procedure is
 * worse than none, because a flat fact that misses is noise a model reads past
 * while a procedure that misses is an instruction it follows.
 */
export function ProcedureMatchPanel({ projectId }: Props) {
  const [task, setTask] = useState('');
  const [result, setResult] = useState<MatchProceduresResult | null>(null);

  const run = useMutation({
    mutationFn: () =>
      predictionOpsApi.matchProcedures(projectId, { task: task.trim() }),
    onSuccess: setResult,
  });

  const matches = result?.procedures ?? [];
  const noneApplied = result !== null && matches.length === 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Test procedure matching')}</CardTitle>
        <CardDescription>
          {t(
            'Describe a task the way someone would say it, and see which recorded procedure fires. Matching reads each procedure’s “when to use” trigger, so this is the only way to check that a procedure will actually surface for the work it was written for.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex gap-2">
          <Input
            value={task}
            onChange={(e) => setTask(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && task.trim()) run.mutate();
            }}
            placeholder={t('e.g. the QA deploy is serving a stale image')}
          />
          <Button
            onClick={() => run.mutate()}
            disabled={!task.trim() || run.isPending}
          >
            <Search className="mr-2 h-4 w-4" />
            {t('Match')}
          </Button>
        </div>

        {run.isError && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              {(run.error as Error)?.message ?? t('Match failed.')}
            </AlertDescription>
          </Alert>
        )}

        {noneApplied && result.truncated === true && (
          // The library was bigger than one read could cover, so "nothing
          // applies" is INCONCLUSIVE rather than a finding — the procedure that
          // would have fired may never have been examined. Styled as a warning
          // because a reader who takes this for a clean negative is being
          // misled by an absence.
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              {t(
                'Inconclusive — this project has more procedures than could be searched in one pass, so a matching one may exist and simply was not examined. Do not read this as “no established method”.',
              )}
            </AlertDescription>
          </Alert>
        )}

        {noneApplied && result.truncated !== true && (
          <Alert>
            <AlertDescription>
              {result.candidatesConsidered === 0
                ? t(
                    'No procedures in this project are matchable yet. A procedure needs a “when to use” trigger and must be confirmed before it can fire — induced candidates stay invisible until a steward approves them.',
                  )
                : t(
                    'No procedure applies to this task. That is a complete answer, not a lookup failure: {n} procedures were considered and none of their triggers fit. An agent asking this would be told to use its own judgment.',
                    { n: result.candidatesConsidered },
                  )}
            </AlertDescription>
          </Alert>
        )}

        {matches.map((m) => {
          // A match that cleared the bar on goal/steps alone is a weaker claim
          // than one whose declared trigger fit, and is labelled as such rather
          // than presented identically.
          const strength =
            m.triggerScore >= 0.5
              ? { label: t('Strong match'), variant: 'default' as const }
              : m.triggerScore > 0
                ? { label: t('Partial match'), variant: 'outline' as const }
                : {
                    label: t('Weak — trigger did not fit'),
                    variant: 'destructive' as const,
                  };
          return (
            <div key={m.memoryId} className="rounded-md border p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Badge variant={strength.variant}>{strength.label}</Badge>
                <span className="text-xs text-muted-foreground">
                  {t('score {s} · trigger {tr}', {
                    s: m.score.toFixed(2),
                    tr: m.triggerScore.toFixed(2),
                  })}
                </span>
              </div>
              <div className="text-sm font-medium">{m.goal}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {t('When: ')}
                {m.whenToUse}
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {m.reason}
              </div>
              <pre className="mt-3 whitespace-pre-wrap rounded bg-muted p-3 text-xs">
                {m.content}
              </pre>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
