import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Clock, GitBranch } from 'lucide-react';
import React from 'react';

import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import {
  memorySotaApi,
  type GraphEdge,
} from '@/features/admin-memory/lib/memory-sota-api';

const WINDOW_DAYS = 180;
const STEPS = 60; // slider granularity

/**
 * Knowledge-graph "time machine". A slider scrubs an `asOf` instant over the
 * last {WINDOW_DAYS} days; the panel shows the edges the engine believed were
 * current at that moment (bi-temporal QueryGraph). Answers "what did we know
 * about this project on date X" — belief revision + temporal supersession made
 * visible.
 */
export function GraphTimeline({ projectId }: { projectId: string }) {
  const now = React.useMemo(() => Date.now(), []);
  const windowMs = WINDOW_DAYS * 24 * 60 * 60 * 1000;
  // pos 0 = WINDOW_DAYS ago, STEPS = now.
  const [pos, setPos] = React.useState(STEPS);

  const isNow = pos >= STEPS;
  const asOfMs = now - windowMs + (pos / STEPS) * windowMs;
  const asOf = isNow ? undefined : new Date(asOfMs).toISOString();
  const asOfLabel = isNow
    ? t('Now')
    : new Date(asOfMs).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });

  const edges = useQuery({
    // Bucket by slider step so scrubbing doesn't fire a request per pixel.
    queryKey: ['graph-timeline', projectId, pos],
    queryFn: () => memorySotaApi.queryGraph(projectId, { asOf, limit: 100 }),
  });

  const rows = edges.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GitBranch className="size-4 text-primary" />
          {t('Knowledge graph over time')}
        </CardTitle>
        <CardDescription>
          {t('Scrub the timeline to see what the engine believed at any point.')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Slider
            value={[pos]}
            onValueChange={(v) => setPos(v[0])}
            min={0}
            max={STEPS}
            step={1}
          />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {new Date(now - windowMs).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })}
            </span>
            <span className="flex items-center gap-1 font-medium text-foreground">
              <Clock className="size-3" />
              {asOfLabel}
            </span>
            <span>{t('Now')}</span>
          </div>
        </div>

        <div className="min-h-32 space-y-1.5">
          {edges.isLoading && (
            <>
              <Skeleton className="h-8" />
              <Skeleton className="h-8" />
              <Skeleton className="h-8" />
            </>
          )}
          {!edges.isLoading && rows.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t('No relationships were current at this time.')}
            </p>
          )}
          {rows.map((e) => (
            <EdgeRow key={e.id} edge={e} />
          ))}
        </div>
        {rows.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {t('{count} relationships current', { count: rows.length })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function EdgeRow({ edge }: { edge: GraphEdge }) {
  const object = edge.objectLiteral ?? edge.objectId ?? '?';
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-sm">
      <span className="truncate font-mono text-xs text-muted-foreground">
        {edge.subjectId}
      </span>
      <Badge variant="accent" className="shrink-0 font-normal">
        {edge.predicate}
      </Badge>
      <span className="truncate font-medium text-foreground">{object}</span>
    </div>
  );
}
