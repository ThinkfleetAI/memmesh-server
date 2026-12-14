import {
  BrainConnectorSource,
  ConnectorSourceStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import { AlertCircle, Database, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { brainSourcesHooks } from '../lib/brain-sources-hooks';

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';

/**
 * Brain Studio → Data. Manage where a brain's live data comes from.
 *
 * ## Why this screen is shaped the way it is
 *
 * A connector source is a `ConnectorSource` JSON blob, and the honest developer
 * UI for one is a JSON editor. That is the wrong screen for the person who
 * knows what the data MEANS — they know "each row is a customer and the number
 * I care about is the invoice total", not `observation.subjectExternalIdPath`.
 *
 * So the form is written as a sentence about the data, and the JSON is built
 * from it. The raw spec stays visible in a preview rather than hidden, because
 * the person configuring it usually has to hand the paths to someone who can
 * check them against a real payload.
 *
 * ## The one thing this screen insists on
 *
 * A source can map records into FACTS (prose, feeds recall) or OBSERVATIONS
 * (numbers against a subject over time, feeds predictions) or both. Those look
 * equally successful in every log line — "connector refresh ok" — while only
 * one of them makes a brain predictable. Facts-only sources are therefore
 * marked as such, and the refresh result reports both counts, so "I connected
 * the data and predictions still abstain" is diagnosable from this screen
 * instead of from the database.
 */

type SourceRow = BrainConnectorSource & { spec?: unknown };

/** The subset of the spec this form authors. Advanced users can still POST raw. */
type FormState = {
  name: string;
  url: string;
  authType: 'none' | 'bearer' | 'api_key';
  apiKeyName: string;
  itemsPath: string;
  subjectKind: string;
  subjectIdPath: string;
  attributeKey: string;
  valuePath: string;
  observedAtPath: string;
};

const EMPTY_FORM: FormState = {
  name: '',
  url: '',
  authType: 'none',
  apiKeyName: '',
  itemsPath: '',
  subjectKind: '',
  subjectIdPath: '',
  attributeKey: '',
  valuePath: '',
  observedAtPath: '',
};

/**
 * Build the `ConnectorSource` spec from the sentence form.
 *
 * Only emits an `observation` mapping when every field it needs is present.
 * A half-specified mapping would be accepted by the server and then silently
 * skip every record at map time (`mapPayloadToMemory` drops records missing a
 * required field), producing a source that refreshes successfully forever and
 * ingests nothing — the exact failure this whole screen exists to prevent.
 */
export function buildSpec(form: FormState): Record<string, unknown> {
  const observationComplete =
    form.subjectKind.trim() !== '' &&
    form.subjectIdPath.trim() !== '' &&
    form.attributeKey.trim() !== '' &&
    form.valuePath.trim() !== '';

  return {
    type: 'http',
    auth:
      form.authType === 'none'
        ? { type: 'none' }
        : form.authType === 'bearer'
        ? { type: 'bearer' }
        : {
            type: 'api_key',
            apiKeyIn: 'header',
            apiKeyName: form.apiKeyName.trim() || 'X-API-Key',
          },
    refresh: { cadence: 'on_demand' },
    request: { url: form.url.trim(), method: 'GET' },
    map: {
      ...(form.itemsPath.trim() ? { itemsPath: form.itemsPath.trim() } : {}),
      ...(observationComplete
        ? {
            observation: {
              subjectKind: form.subjectKind.trim(),
              subjectExternalIdPath: form.subjectIdPath.trim(),
              attributeKey: form.attributeKey.trim(),
              valuePath: form.valuePath.trim(),
              ...(form.observedAtPath.trim()
                ? { observedAtPath: form.observedAtPath.trim() }
                : {}),
            },
          }
        : {}),
    },
  };
}

/** Whether a stored source maps anything into the typed-observation store. */
export function feedsPredictions(spec: unknown): boolean {
  const map = (spec as { map?: { observation?: unknown } } | null)?.map;
  return Boolean(map?.observation);
}

const StatusBadge = ({ source }: { source: SourceRow }) => {
  if (source.status === ConnectorSourceStatus.ERROR) {
    return <Badge variant="destructive">{t('Error')}</Badge>;
  }
  if (source.status === ConnectorSourceStatus.PAUSED) {
    return <Badge variant="ghost">{t('Paused')}</Badge>;
  }
  return <Badge variant="outline">{t('Active')}</Badge>;
};

const SourceCard = ({
  source,
  projectId,
  brainId,
  canWrite,
}: {
  source: SourceRow;
  projectId: string;
  brainId: string;
  canWrite: boolean;
}) => {
  const refresh = brainSourcesHooks.useRefresh(projectId, brainId);
  const remove = brainSourcesHooks.useDelete(projectId, brainId);
  const predictive = feedsPredictions(source.spec);

  const runRefresh = () => {
    refresh.mutate(source.id, {
      onSuccess: (report) => {
        // Report BOTH counts. A run that ingested facts but no observations is
        // a successful refresh and a predictively useless one.
        toast.success(t('Sync complete'), {
          description: t(
            '{{facts}} fact(s), {{observations}} measurement(s) ingested.',
            {
              facts: report.facts,
              observations: report.observations,
            },
          ),
        });
      },
      onError: (err: Error) =>
        toast.error(t('Sync failed'), { description: err.message }),
    });
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="font-medium">{source.name}</span>
            <StatusBadge source={source} />
            {!predictive && (
              <Badge variant="accent" className="font-normal">
                {t('Recall only')}
              </Badge>
            )}
          </div>
          <span className="text-sm text-muted-foreground">
            {source.lastRefreshAt
              ? t('Last synced {{when}}', {
                  when: new Date(source.lastRefreshAt).toLocaleString(),
                })
              : t('Never synced')}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!canWrite || refresh.isPending}
            onClick={runRefresh}
          >
            <RefreshCw
              className={`mr-2 h-4 w-4 ${
                refresh.isPending ? 'animate-spin' : ''
              }`}
            />
            {t('Sync now')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!canWrite || remove.isPending}
            onClick={() =>
              remove.mutate(source.id, {
                onSuccess: () => toast.success(t('Data source removed')),
              })
            }
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {!predictive && (
        <p className="text-sm text-muted-foreground">
          {t(
            'This source stores text the brain can recall, but no measurements — so predictions cannot use it. Add a measurement mapping to change that.',
          )}
        </p>
      )}

      {source.lastError && (
        <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-all">{source.lastError}</span>
        </div>
      )}
    </div>
  );
};

const AddSourceDialog = ({
  open,
  onOpenChange,
  projectId,
  brainId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  brainId: string;
}) => {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const create = brainSourcesHooks.useCreate(projectId, brainId);
  const set = (k: keyof FormState) => (v: string) =>
    setForm((f) => ({ ...f, [k]: v }));

  const spec = useMemo(() => buildSpec(form), [form]);
  const predictive = feedsPredictions(spec);
  const canSave = form.name.trim() !== '' && form.url.trim() !== '';

  const save = () => {
    create.mutate(
      { name: form.name.trim(), sourceType: 'http', spec },
      {
        onSuccess: () => {
          toast.success(t('Data source added'));
          setForm(EMPTY_FORM);
          onOpenChange(false);
        },
        onError: (err: Error) =>
          toast.error(t('Could not add data source'), {
            description: err.message,
          }),
      },
    );
  };

  const field = (
    id: keyof FormState,
    label: string,
    placeholder: string,
    hint?: string,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={form[id]}
        placeholder={placeholder}
        onChange={(e) => set(id)(e.target.value)}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('Connect a data source')}</DialogTitle>
          <DialogDescription>
            {t(
              'Pull records from an API into this brain. Describe what the records mean and the brain will track them over time.',
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 py-2">
          {field(
            'name',
            t('Name'),
            t('e.g. Stripe invoices'),
            t('How this source appears in the list.'),
          )}
          {field(
            'url',
            t('API address'),
            'https://api.example.com/v1/invoices',
          )}

          <div className="flex flex-col gap-1.5">
            <Label>{t('Authentication')}</Label>
            <Select
              value={form.authType}
              onValueChange={(v) => set('authType')(v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t('None')}</SelectItem>
                <SelectItem value="bearer">{t('Bearer token')}</SelectItem>
                <SelectItem value="api_key">{t('API key header')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {form.authType === 'api_key' &&
            field('apiKeyName', t('Header name'), 'X-API-Key')}

          <Separator />

          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">
              {t('What do the records mean?')}
            </span>
            <p className="text-xs text-muted-foreground">
              {t(
                'Use dotted paths into the response, e.g. "data" or "customer.id".',
              )}
            </p>
          </div>

          {field(
            'itemsPath',
            t('Where is the list of records?'),
            'data',
            t('Leave blank if the response is a single record.'),
          )}
          {field(
            'subjectKind',
            t('Each record is about a…'),
            t('e.g. customer, patient, account'),
          )}
          {field('subjectIdPath', t('…identified by'), 'customer_id')}

          <Separator />

          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">
              {t('What should we measure?')}
            </span>
            <p className="text-xs text-muted-foreground">
              {t(
                'The number tracked over time. Without it this source feeds recall but not predictions.',
              )}
            </p>
          </div>

          {field(
            'attributeKey',
            t('Call this measurement'),
            t('e.g. invoice_amount'),
          )}
          {field('valuePath', t('Read the number from'), 'amount_paid')}
          {field(
            'observedAtPath',
            t('Timestamp field (optional)'),
            'created',
            t('Defaults to sync time, which makes history less accurate.'),
          )}

          {!predictive && (
            <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              {t(
                'No measurement configured yet — this source will store text for recall only.',
              )}
            </div>
          )}

          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              {t('Preview configuration')}
            </summary>
            <pre className="mt-3 max-h-64 overflow-auto rounded bg-muted p-3 text-xs">
              {JSON.stringify(spec, null, 2)}
            </pre>
          </details>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button disabled={!canSave || create.isPending} onClick={save}>
            {t('Add data source')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const BrainSourcesPanel = ({
  projectId,
  brainId,
  canWrite,
}: {
  projectId: string;
  brainId: string;
  canWrite: boolean;
}) => {
  const [adding, setAdding] = useState(false);
  const { data: sources, isLoading } = brainSourcesHooks.useList(
    projectId,
    brainId,
  );

  const predictiveCount = (sources ?? []).filter((s) =>
    feedsPredictions((s as SourceRow).spec),
  ).length;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="flex flex-col gap-1">
          <CardTitle>{t('Data sources')}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t(
              'Live systems this brain pulls from. Measurements from these feed predictions.',
            )}
          </p>
        </div>
        <Button size="sm" disabled={!canWrite} onClick={() => setAdding(true)}>
          <Plus className="mr-2 h-4 w-4" />
          {t('Add source')}
        </Button>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {isLoading && (
          <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
        )}

        {!isLoading && (sources ?? []).length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center">
            <Database className="h-8 w-8 text-muted-foreground" />
            <span className="font-medium">{t('No data sources yet')}</span>
            <p className="max-w-md text-sm text-muted-foreground">
              {t(
                'Predictions need measurements over time. Connect a system that reports numbers about your customers, accounts or cases.',
              )}
            </p>
          </div>
        )}

        {(sources ?? []).map((s) => (
          <SourceCard
            key={s.id}
            source={s as SourceRow}
            projectId={projectId}
            brainId={brainId}
            canWrite={canWrite}
          />
        ))}

        {!isLoading && (sources ?? []).length > 0 && predictiveCount === 0 && (
          <p className="text-sm text-muted-foreground">
            {t(
              'None of these sources record measurements, so predictions on this brain have nothing to work from.',
            )}
          </p>
        )}
      </CardContent>

      <AddSourceDialog
        open={adding}
        onOpenChange={setAdding}
        projectId={projectId}
        brainId={brainId}
      />
    </Card>
  );
};
