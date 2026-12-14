import { t } from 'i18next';
import { Plus, Target, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { PredictionTarget } from '../lib/prediction-targets-api';
import { predictionTargetsHooks } from '../lib/prediction-targets-hooks';
import {
  buildTargetRequest,
  EMPTY_VALUES,
  missingFields,
  renderSentence,
  Template,
  TEMPLATES,
  TemplateValues,
} from '../lib/target-definition-builder';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

/**
 * Brain Studio → Predictions. The questions this brain answers.
 *
 * A target is the durable, named form of a question: `/predict` references it
 * by name, and calibration is scored against it as outcomes resolve. Authoring
 * one is therefore a configuration act by someone who understands the DOMAIN,
 * not the DSL — so the screen offers questions ("has someone gone quiet?") and
 * derives the definition, the kind, and the horizon from the answer.
 *
 * See `target-definition-builder.ts` for why the template owns the `kind`: the
 * legal pairings between definition shape and kind are a registry constraint
 * that is not guessable from the UI, and getting one wrong produces a target
 * that registers and then never resolves.
 */

const KIND_LABELS: Record<string, string> = {
  event_occurrence: 'Yes / no',
  event_time: 'When',
  numeric: 'How much',
  anomaly: 'Unusual',
};

const TargetCard = ({
  target,
  projectId,
  brainId,
  canWrite,
}: {
  target: PredictionTarget;
  projectId: string;
  brainId?: string;
  canWrite: boolean;
}) => {
  const remove = predictionTargetsHooks.useRemove(projectId, brainId);
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="font-medium">{target.name}</span>
          <Badge variant="outline">
            {t(KIND_LABELS[target.kind] ?? target.kind)}
          </Badge>
          {!target.enabled && <Badge variant="ghost">{t('Disabled')}</Badge>}
        </div>
        {target.description && (
          <p className="text-sm text-muted-foreground">{target.description}</p>
        )}
        <p className="text-xs text-muted-foreground">
          {target.horizonDays
            ? t('Looks {{days}} days ahead', { days: target.horizonDays })
            : t('Default horizon')}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        disabled={!canWrite || remove.isPending}
        onClick={() =>
          remove.mutate(target.name, {
            onSuccess: () => toast.success(t('Question removed')),
            onError: (err: Error) =>
              toast.error(t('Could not remove'), { description: err.message }),
          })
        }
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
};

const AddTargetDialog = ({
  open,
  onOpenChange,
  projectId,
  brainId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  brainId?: string;
}) => {
  const [template, setTemplate] = useState<Template>(TEMPLATES[0]);
  const [values, setValues] = useState<TemplateValues>(EMPTY_VALUES);
  const [name, setName] = useState('');
  const define = predictionTargetsHooks.useDefine(projectId, brainId);

  const missing = useMemo(
    () => missingFields(template, values),
    [template, values],
  );
  const sentence = useMemo(
    () => renderSentence(template, values),
    [template, values],
  );
  const canSave = name.trim() !== '' && missing.length === 0;

  const reset = () => {
    setTemplate(TEMPLATES[0]);
    setValues(EMPTY_VALUES);
    setName('');
  };

  const save = () => {
    define.mutate(
      buildTargetRequest({
        name,
        description: sentence,
        template,
        values,
        brainId,
      }),
      {
        onSuccess: () => {
          toast.success(t('Question added'));
          reset();
          onOpenChange(false);
        },
        onError: (err: Error) =>
          toast.error(t('Could not add question'), {
            description: err.message,
          }),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('Add a question')}</DialogTitle>
          <DialogDescription>
            {t(
              'Pick what you want to know. The brain answers it with a confidence range, and says so when the data cannot support an answer.',
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 py-2">
          <div className="flex flex-col gap-2">
            <Label>{t('What do you want to know?')}</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {TEMPLATES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setTemplate(option)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    template.id === option.id
                      ? 'border-primary bg-primary/5'
                      : 'hover:bg-muted/50'
                  }`}
                >
                  <span className="block text-sm font-medium">
                    {t(option.title)}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {t(KIND_LABELS[option.kind] ?? option.kind)}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t(template.help)}</p>
          </div>

          <Separator />

          <div className="flex flex-col gap-4">
            {template.fields.map((field) => (
              <div key={field.key} className="flex flex-col gap-1.5">
                <Label htmlFor={field.key}>{t(field.label)}</Label>
                <Input
                  id={field.key}
                  type={field.kind === 'number' ? 'number' : 'text'}
                  value={String(values[field.key] ?? '')}
                  placeholder={field.placeholder}
                  onChange={(e) =>
                    setValues((v) => ({
                      ...v,
                      [field.key]:
                        field.kind === 'number'
                          ? Number(e.target.value)
                          : e.target.value,
                    }))
                  }
                />
                {field.key === 'event' && (
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'Must match the activity name exactly as it is recorded.',
                    )}
                  </p>
                )}
                {field.key === 'attribute' && (
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'The measurement name from a data source, e.g. invoice_amount.',
                    )}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-md border bg-muted/40 p-3">
            <span className="text-xs uppercase tracking-wide text-muted-foreground">
              {t('This question reads')}
            </span>
            <p className="mt-1 text-sm font-medium">{sentence}</p>
          </div>

          <Separator />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="target-name">{t('Name this question')}</Label>
            <Input
              id="target-name"
              value={name}
              placeholder={t('e.g. payment_lapse_90d')}
              onChange={(e) => setName(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t(
                'How agents and reports refer to it. Reusing a name updates the existing question.',
              )}
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button disabled={!canSave || define.isPending} onClick={save}>
            {t('Add question')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const PredictionTargetsPanel = ({
  projectId,
  brainId,
  canWrite,
}: {
  projectId: string;
  brainId?: string;
  canWrite: boolean;
}) => {
  const [adding, setAdding] = useState(false);
  const { data, isLoading } = predictionTargetsHooks.useList(
    projectId,
    brainId,
  );
  const targets = data?.targets ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="flex flex-col gap-1">
          <CardTitle>{t('Questions')}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t(
              'What this brain predicts. Every answer carries a confidence range, and abstains when the data cannot support one.',
            )}
          </p>
        </div>
        <Button size="sm" disabled={!canWrite} onClick={() => setAdding(true)}>
          <Plus className="mr-2 h-4 w-4" />
          {t('Add question')}
        </Button>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {isLoading && (
          <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
        )}

        {!isLoading && targets.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center">
            <Target className="h-8 w-8 text-muted-foreground" />
            <span className="font-medium">{t('No questions yet')}</span>
            <p className="max-w-md text-sm text-muted-foreground">
              {t(
                'Add a question this brain should answer — whether an account has gone quiet, how much will be invoiced, whether a value is unusual.',
              )}
            </p>
          </div>
        )}

        {targets.map((target) => (
          <TargetCard
            key={target.id}
            target={target}
            projectId={projectId}
            brainId={brainId}
            canWrite={canWrite}
          />
        ))}
      </CardContent>

      <AddTargetDialog
        open={adding}
        onOpenChange={setAdding}
        projectId={projectId}
        brainId={brainId}
      />
    </Card>
  );
};
