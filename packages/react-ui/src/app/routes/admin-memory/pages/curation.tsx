import { t } from 'i18next';
import {
  GitMerge,
  History as HistoryIcon,
  Moon,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { authenticationSession } from '@/lib/authentication-session';
import { routesThatRequireProjectId } from '@/lib/utils';

import { AdminMemoryShell } from '../shell';

/**
 * Curation — the "what your memory does automatically to stay current" surface.
 *
 * Mem0 packages this as "Dream" (Synthesis / Supersede / Merge). We already run
 * all three engines; this page just makes them legible in one place, with the
 * honest twist that Merge is human-in-the-loop review here (auto-merging
 * structured facts is unsafe), not a silent background collapse.
 */

type MechanismState = 'always-on' | 'review' | 'plan';

function StatusBadge({ state }: { state: MechanismState }) {
  if (state === 'always-on') {
    return <Badge variant="success">{t('Always on')}</Badge>;
  }
  if (state === 'review') {
    return <Badge variant="accent">{t('Human review')}</Badge>;
  }
  return <Badge variant="outline">{t('Plan feature')}</Badge>;
}

function MechanismCard({
  icon: Icon,
  title,
  description,
  state,
  stat,
  statLabel,
  action,
}: {
  icon: typeof GitMerge;
  title: string;
  description: string;
  state: MechanismState;
  stat: React.ReactNode;
  statLabel: string;
  action?: { to: string; label: string };
}) {
  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-muted p-1.5">
              <Icon className="size-4" />
            </span>
            <CardTitle className="text-sm">{t(title)}</CardTitle>
          </div>
          <StatusBadge state={state} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t(description)}</p>
        <div className="mt-auto flex items-end justify-between">
          <div>
            <div className="text-2xl font-semibold tabular-nums">{stat}</div>
            <div className="text-xs text-muted-foreground">{t(statLabel)}</div>
          </div>
          {action && (
            <Button asChild variant="outline" size="sm">
              <Link to={authenticationSession.appendProjectRoutePrefix(action.to)}>
                {t(action.label)}
                <ArrowRight className="ml-1.5 size-4" />
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function CurationPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;

  const { data: stats, isLoading: statsLoading } =
    adminMemoryHooks.useStats(projectId);
  const { data: dupData, isLoading: dupLoading } =
    adminMemoryHooks.useConsolidationCandidates(projectId, {
      status: 'pending',
      limit: 1,
    });

  const isLoading = statsLoading || dupLoading;

  const pendingMerges = dupData?.counts?.pending ?? 0;
  const superseded = stats?.byStatus?.['superseded'] ?? 0;
  const patterns = stats?.patternCount ?? 0;

  const fmt = (n: number) => n.toLocaleString();

  return (
    <AdminMemoryShell>
      <div className="mb-6 flex items-start gap-3">
        <span className="rounded-lg bg-primary/10 p-2 text-primary">
          <Moon className="size-5" />
        </span>
        <div>
          <h2 className="text-lg font-semibold">{t('Curation')}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t(
              'Background curation keeps your memory current, automatically. As new facts arrive, the engine merges duplicates, retires outdated beliefs, and consolidates recurring signals into durable patterns — so retrieval stays clean without manual upkeep.',
            )}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-52 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <MechanismCard
            icon={Sparkles}
            title="Synthesis"
            description="Recurring signals consolidate into durable pattern memories that the engine can retrieve as a single, high-confidence fact."
            state="always-on"
            stat={fmt(patterns)}
            statLabel="Patterns learned"
          />
          <MechanismCard
            icon={HistoryIcon}
            title="Supersede"
            description="When a newer fact contradicts an older one, the older belief is retired — kept for audit, but excluded from live retrieval."
            state="always-on"
            stat={fmt(superseded)}
            statLabel="Memories superseded"
          />
          <MechanismCard
            icon={GitMerge}
            title="Merge"
            description="Near-duplicate memories fold into one canonical record. Structured facts are held for human review first, since a shared template can hide distinct numbers or dates."
            state="review"
            stat={fmt(pendingMerges)}
            statLabel="Awaiting review"
            action={{
              to: routesThatRequireProjectId.agentMemoryReview,
              label: 'Review',
            }}
          />
        </div>
      )}

      <p className="mt-6 text-xs text-muted-foreground">
        {t(
          'Supersession and synthesis run continuously in the background. Merges surface in the Review Queue so you stay in control of what collapses.',
        )}
      </p>
    </AdminMemoryShell>
  );
}
