import { Permission } from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronDown, FlaskConical, RotateCcw, Upload } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { LoadingSpinner } from '@/components/ui/spinner';
import {
  adminMemoryApi,
  InduceProceduresParams,
  InduceProceduresResult,
} from '@/features/admin-memory/lib/admin-memory-api';
import {
  ADMIN_MEMORY_QUERY_KEY,
  MEMORY_REVIEW_QUERY_KEY,
} from '@/features/admin-memory/lib/admin-memory-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { cn } from '@/lib/utils';

/**
 * Run induction — turn this project's verified reasoning traces into candidate
 * procedures.
 *
 * The engine has been able to do this since InduceProcedures shipped and the
 * API route has existed alongside it, but nothing in the console called either,
 * so the one step that turns captured reasoning into reusable method was
 * reachable only with curl.
 *
 * Three deliberate choices:
 *
 *  * **Dry run is a separate button, and it is the primary one.** Induction
 *    writes rows that are later injected into a model's context as method, and
 *    the sane first move on a corpus you have not induced from is to look at
 *    what it *would* produce.
 *  * **Promotion is never automatic.** Candidates land PENDING in the review
 *    queue. This panel does not confirm anything, and says so.
 *  * **The tuning is collapsed behind defaults.** These four numbers decide
 *    what counts as "a method" rather than a coincidence, and the defaults are
 *    the engine's own. Someone who has not yet looked at a dry run has no basis
 *    to move them, so they are available but not in the way.
 */

/**
 * The engine's own defaults (InduceParams::default in
 * crates/memory-retrieve/src/mining/induce.rs). Mirrored rather than fetched:
 * the request omits any value left at its default, so the engine stays the
 * single source of truth and a drift here changes what the UI *shows*, never
 * what the engine *does*.
 */
type Tuning = {
  simThreshold: number;
  minSupport: number;
  minConsistency: number;
  maxSources: number;
};

const DEFAULTS: Tuning = {
  simThreshold: 0.6,
  minSupport: 3,
  minConsistency: 0.5,
  maxSources: 20,
};

/** Only send what the operator actually moved. */
function changedFrom(tuning: Tuning): InduceProceduresParams {
  const out: InduceProceduresParams = {};
  if (tuning.simThreshold !== DEFAULTS.simThreshold)
    out.simThreshold = tuning.simThreshold;
  if (tuning.minSupport !== DEFAULTS.minSupport)
    out.minSupport = tuning.minSupport;
  if (tuning.minConsistency !== DEFAULTS.minConsistency)
    out.minConsistency = tuning.minConsistency;
  if (tuning.maxSources !== DEFAULTS.maxSources)
    out.maxSources = tuning.maxSources;
  return out;
}

function TuningRow({
  label,
  hint,
  value,
  min,
  max,
  step,
  format,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-xs">{label}</Label>
        <span className="font-mono text-xs text-muted-foreground">
          {format(value)}
        </span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={([v]) => onChange(v)}
      />
      <p className="text-[11px] leading-tight text-muted-foreground">{hint}</p>
    </div>
  );
}

export function InduceProceduresPanel({
  projectId,
  brainId,
}: {
  projectId: string;
  brainId?: string;
}) {
  const { checkAccess } = useAuthorization();
  const canManagePolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);
  const queryClient = useQueryClient();
  const [result, setResult] = useState<InduceProceduresResult | null>(null);
  const [promoted, setPromoted] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  const [tuning, setTuning] = useState<Tuning>({ ...DEFAULTS });

  const overrides = changedFrom(tuning);
  const isTuned = Object.keys(overrides).length > 0;

  const run = useMutation({
    mutationFn: (promote: boolean) =>
      adminMemoryApi.induceProcedures(projectId, {
        ...overrides,
        ...(brainId ? { brainId } : {}),
        promote,
      }),
    onSuccess: (data, promote) => {
      setResult(data);
      setPromoted(promote);
      if (promote) {
        // Promoted candidates land in the review queue, which is the surface
        // the operator goes to next.
        queryClient.invalidateQueries({ queryKey: MEMORY_REVIEW_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
        toast.success(
          typeof data.updatedCount === 'number'
            ? t('{created} new, {updated} refreshed', {
                created: data.promotedCount,
                updated: data.updatedCount,
              })
            : t('{created} drafts created', { created: data.promotedCount }),
        );
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const busy = run.isPending;

  // `updatedCount` and `stepTools` arrived with the idempotent-induction engine
  // change, and the console deploys separately from the engine. Against an
  // older engine these are simply absent, and rendering an absent number would
  // print "undefined refreshed" — so the dedupe line is shown only when the
  // engine actually reported it, rather than defaulted to 0, which would claim
  // "0 duplicates" from an engine that in fact duplicates everything.
  const reportsDedupe = typeof result?.updatedCount === 'number';

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Build from past work')}</CardTitle>
        <CardDescription>
          {t(
            'When the same job has been done several times and checked, turn it into one repeatable playbook.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Collapsible open={tuningOpen} onOpenChange={setTuningOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
              <ChevronDown
                className={cn(
                  'mr-1 h-3.5 w-3.5 transition-transform',
                  tuningOpen && 'rotate-180',
                )}
              />
              {t('Advanced settings')}
              {isTuned && (
                <Badge variant="outline" className="ml-2 text-[10px]">
                  {t('{n} changed', { n: Object.keys(overrides).length })}
                </Badge>
              )}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 rounded-md border p-3">
            <p className="text-[11px] leading-tight text-muted-foreground">
              {t(
                'Most teams never need these. Loosening them produces more drafts, not better ones — and every draft is something someone has to read.',
              )}
            </p>

            <TuningRow
              label={t('How many times must it have happened?')}
              hint={t(
                'Twice is a coincidence. Higher means fewer, better-evidenced playbooks.',
              )}
              value={tuning.minSupport}
              min={2}
              max={20}
              step={1}
              format={(v) => t('{n} traces', { n: v })}
              disabled={busy}
              onChange={(v) => setTuning((s) => ({ ...s, minSupport: v }))}
            />
            <TuningRow
              label={t('How alike must the examples be?')}
              hint={t(
                'Higher keeps similar jobs separate. Lower merges them into one playbook.',
              )}
              value={tuning.simThreshold}
              min={0.1}
              max={0.95}
              step={0.05}
              format={(v) => v.toFixed(2)}
              disabled={busy}
              onChange={(v) => setTuning((s) => ({ ...s, simThreshold: v }))}
            />
            <TuningRow
              label={t('How consistent must they be?')}
              hint={t(
                'Drops groups that were bundled together but do not really describe one job.',
              )}
              value={tuning.minConsistency}
              min={0.1}
              max={0.95}
              step={0.05}
              format={(v) => v.toFixed(2)}
              disabled={busy}
              onChange={(v) => setTuning((s) => ({ ...s, minConsistency: v }))}
            />
            <TuningRow
              label={t('Examples to keep as evidence')}
              hint={t(
                'Shown on the draft so a reviewer can see what it came from. Does not change the playbook.',
              )}
              value={tuning.maxSources}
              min={1}
              max={200}
              step={1}
              format={(v) => `${v}`}
              disabled={busy}
              onChange={(v) => setTuning((s) => ({ ...s, maxSources: v }))}
            />

            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={!isTuned || busy}
              onClick={() => setTuning({ ...DEFAULTS })}
            >
              <RotateCcw className="mr-1 h-3.5 w-3.5" />
              {t('Reset')}
            </Button>
          </CollapsibleContent>
        </Collapsible>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !canManagePolicy}
            onClick={() => run.mutate(false)}
          >
            {busy ? (
              <LoadingSpinner className="mr-2 size-4" />
            ) : (
              <FlaskConical className="mr-2 h-4 w-4" />
            )}
            {t('Preview')}
          </Button>
          <Button
            size="sm"
            disabled={busy || !canManagePolicy}
            onClick={() => run.mutate(true)}
          >
            <Upload className="mr-2 h-4 w-4" />
            {t('Create drafts for approval')}
          </Button>
          {!canManagePolicy && (
            <span className="text-xs text-muted-foreground">
              {t('You do not have permission to do this.')}
            </span>
          )}
        </div>

        {busy && (
          <p className="text-xs text-muted-foreground">
            {t(
              'Reading everything your team has done. On a busy project this takes a minute.',
            )}
          </p>
        )}

        {/* Surfaced inline as well as in the toast: a toast that has been
            dismissed leaves an operator staring at a stale previous result with
            no sign the last run failed. */}
        {run.isError && (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
            {t('That did not work')}: {(run.error as Error).message}
          </p>
        )}

        {result && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="outline">
                {t('{n} jobs reviewed', { n: result.tracesAnalyzed })}
              </Badge>
              <Badge variant="outline">
                {t('{n} playbooks found', { n: result.procedures.length })}
              </Badge>
              {!promoted && (
                <Badge variant="ghost">{t('preview — nothing saved')}</Badge>
              )}
              {promoted && (
                <>
                  <Badge variant="default">
                    {t('{n} new drafts', { n: result.promotedCount })}
                  </Badge>
                  {/* Reported separately from "created" on purpose: induction
                      re-reads the whole corpus every run, so without this a run
                      that re-derived 40 known methods is indistinguishable from
                      one that discovered 40 new ones. */}
                  {reportsDedupe && (
                    <Badge variant="outline">
                      {t('{n} you already had', {
                        n: result.updatedCount,
                      })}
                    </Badge>
                  )}
                  {result.promoteFailed > 0 && (
                    <Badge variant="destructive">
                      {t('{n} failed to persist', {
                        n: result.promoteFailed,
                      })}
                    </Badge>
                  )}
                </>
              )}
            </div>

            {result.truncated && (
              // Not a warning about speed. Induction CLUSTERS its input, so a
              // truncated read yields procedures induced from an arbitrary
              // slice whose support counts describe the slice — and the numbers
              // look identical either way.
              <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                {t(
                  'There was more work than this could read in one go, so these results cover only part of it. Do not create drafts from this run.',
                )}
              </p>
            )}

            {result.procedures.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t(
                  'Nothing found yet. This needs the same job done several times and checked. A few unrelated tasks will correctly produce nothing.',
                )}
              </p>
            ) : (
              <div className="space-y-3">
                {result.procedures.map((p, i) => (
                  <div
                    key={p.procedureId || `${p.goal}-${i}`}
                    className="rounded-md border p-3"
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{p.goal}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {t('seen {n} times', { n: p.support })}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {t('{n} consistent', {
                          n: p.consistency.toFixed(2),
                        })}
                      </Badge>
                    </div>
                    <p className="mb-2 text-xs text-muted-foreground">
                      {t('Use when')}: {p.whenToUse}
                    </p>
                    <ol className="ml-4 list-decimal space-y-0.5 text-xs">
                      {p.steps.map((step, si) => {
                        // Parallel array: '' means the traces agreed on no tool
                        // for this step, which is a different claim from "this
                        // procedure has no tools at all".
                        const tool = p.stepTools?.[si];
                        return (
                          <li key={si}>
                            {step}
                            {tool ? (
                              <code className="ml-1 rounded bg-muted px-1 py-0.5 text-[10px]">
                                {tool}
                              </code>
                            ) : null}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </div>
            )}

            {promoted &&
              result.promotedCount + (result.updatedCount ?? 0) > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'These are pending. Confirm them in the review queue before any model is told to follow them.',
                  )}
                </p>
              )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
