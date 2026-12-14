import {
  ClawdbotMemoryItem,
  isInducibleTrace,
  MemoryItemType,
  MemoryStatus,
  ReasoningTraceMetadata,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowRight } from 'lucide-react';
import { ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  BrainScopeSelect,
  PROJECT_SCOPE,
} from '@/features/admin-memory/components/brain-scope-select';
import { InduceProceduresPanel } from '@/features/admin-memory/components/induce-procedures-panel';
import { LearnSessionPanel } from '@/features/admin-memory/components/learn-session-panel';
import { ProcedureLibraryPanel } from '@/features/admin-memory/components/procedure-library-panel';
import { MemoryListParams } from '@/features/admin-memory/lib/admin-memory-api';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { authenticationSession } from '@/lib/authentication-session';

/**
 * How many traces this page loads. The counts are computed over exactly these
 * rows, so this is also the honesty boundary: hit it and the numbers describe a
 * window rather than the corpus, which the page then says out loud.
 */
const PAGE_SIZE = 200;

function metaOf(item: ClawdbotMemoryItem): ReasoningTraceMetadata | null {
  const meta = item.metadata as ReasoningTraceMetadata | undefined;
  if (
    !meta ||
    typeof meta.question !== 'string' ||
    !Array.isArray(meta.steps)
  ) {
    return null;
  }
  return meta;
}

/** One numbered step, so the page reads in the order the loop runs. */
function Step({
  n,
  title,
  hint,
  children,
}: {
  n: number;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">
          {n}
        </span>
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </div>
      <div className="pl-7">{children}</div>
    </section>
  );
}

/**
 * Reasoning — how method gets into a brain, in the order it happens.
 *
 * The first version of this page was four coequal cards, each opening with a
 * paragraph. It read as documentation: everything was explained and nothing was
 * sequenced, so there was no answer to "what do I do first". This is the same
 * capability arranged as the loop it actually is — capture, distil, seed,
 * review — with each explanation moved next to the thing it explains and the
 * detail collapsed behind it.
 */
export function TracesContent() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const [scope, setScope] = useState<string>(PROJECT_SCOPE);
  const brainId = scope === PROJECT_SCOPE ? undefined : scope;

  const listParams: MemoryListParams = useMemo(
    () => ({
      type: MemoryItemType.REASONING_TRACE,
      limit: PAGE_SIZE,
      ...(brainId ? { brainId } : {}),
    }),
    [brainId],
  );

  const { data: traces = [], isLoading } = adminMemoryHooks.useList(
    projectId,
    listParams,
  );

  // Pending procedures are what steps 2 and 3 produce, so the review link
  // carries a number rather than being an act of faith.
  const pendingParams: MemoryListParams = useMemo(
    () => ({
      type: MemoryItemType.PROCEDURE,
      status: MemoryStatus.PENDING,
      limit: 100,
      ...(brainId ? { brainId } : {}),
    }),
    [brainId],
  );
  const { data: pending = [] } = adminMemoryHooks.useList(
    projectId,
    pendingParams,
  );

  const windowed = traces.length >= PAGE_SIZE;

  const counts = useMemo(() => {
    let inducible = 0;
    let counterexample = 0;
    let unchecked = 0;
    for (const item of traces) {
      const meta = metaOf(item);
      if (!meta) continue;
      if (meta.verified === true) inducible += 1;
      else if (meta.verified === false) counterexample += 1;
      else unchecked += 1;
    }
    return { inducible, counterexample, unchecked };
  }, [traces]);

  const noTraces = !isLoading && traces.length === 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          {t(
            'A playbook is how a job gets done here. Your AI follows it instead of working the approach out from scratch every time.',
          )}
        </p>
        <BrainScopeSelect
          projectId={projectId}
          value={scope}
          onChange={setScope}
        />
      </div>

      <Step
        n={1}
        title={t('What your team has done')}
        hint={t('your AI records each job it works on')}
      >
        {isLoading ? (
          <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
        ) : noTraces ? (
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t(
              'Nothing recorded here yet. Your AI adds to this automatically as it works. To get started before then, add ready-made playbooks in step 3.',
            )}
          </p>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Badge variant="default">
                {t('{n} confirmed working', { n: counts.inducible })}
              </Badge>
              <Badge variant="outline">
                {t('{n} not checked', { n: counts.unchecked })}
              </Badge>
              {counts.counterexample > 0 && (
                <Badge variant="destructive">
                  {t("{n} didn't work", { n: counts.counterexample })}
                </Badge>
              )}
            </div>
            <p className="max-w-2xl text-xs text-muted-foreground">
              {t(
                'Only work that was actually checked becomes a playbook. Your AI will follow a playbook as instructions, so we never turn a guess into one.',
              )}
              {windowed
                ? ` ${t(
                    'Counts cover the {n} most recent shown here, not everything.',
                    { n: PAGE_SIZE },
                  )}`
                : ''}
            </p>

            <Collapsible>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
                  {t('Show the {n} jobs', { n: traces.length })}
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2 space-y-2">
                {traces.map((item) => {
                  const meta = metaOf(item);
                  if (!meta) return null;
                  return (
                    <div key={item.id} className="rounded-md border p-3">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">
                          {meta.question}
                        </span>
                        {isInducibleTrace(meta) ? (
                          <Badge variant="default" className="text-[10px]">
                            {t('checked')}
                            {meta.verification ? `: ${meta.verification}` : ''}
                          </Badge>
                        ) : meta.verified === false ? (
                          <Badge variant="destructive" className="text-[10px]">
                            {t("didn't work")}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            {t('not checked')}
                          </Badge>
                        )}
                      </div>
                      <ol className="ml-4 list-decimal space-y-0.5 text-xs">
                        {meta.steps.map((step, i) => (
                          <li key={i}>
                            {step.text}
                            {step.tool && (
                              <code className="ml-1 rounded bg-muted px-1 py-0.5 text-[10px]">
                                {step.tool}
                              </code>
                            )}
                          </li>
                        ))}
                      </ol>
                    </div>
                  );
                })}
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}
      </Step>

      <Step
        n={2}
        title={t('Turn it into a playbook')}
        hint={t('both create drafts — nothing goes live on its own')}
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <InduceProceduresPanel projectId={projectId} brainId={brainId} />
          <LearnSessionPanel projectId={projectId} brainId={brainId} />
        </div>
      </Step>

      <Step
        n={3}
        title={t('Or start from our library')}
        hint={t('ready-made playbooks for common jobs')}
      >
        <ProcedureLibraryPanel projectId={projectId} brainId={brainId} />
      </Step>

      <Step
        n={4}
        title={t('Approve it')}
        hint={t('your AI cannot use a playbook until you approve it')}
      >
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant={pending.length > 0 ? 'default' : 'outline'}>
            {t('{n} waiting for approval', { n: pending.length })}
          </Badge>
          <Button asChild variant="outline" size="sm">
            <Link
              to={authenticationSession.appendProjectRoutePrefix(
                '/agent-memory/review',
              )}
            >
              {t('Open approvals')}
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </Step>
    </div>
  );
}
