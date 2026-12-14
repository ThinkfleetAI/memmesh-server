import { t } from 'i18next';
import { Activity, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { MemoryEvent } from '@/features/admin-memory/lib/admin-memory-api';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/utils';

import { AdminMemoryShell } from '../shell';

// Map an event-type prefix to a badge tone. The engine namespaces event types
// like `memory.added`, `memory.superseded`, `pattern.formed`, `prediction.*`,
// `alert.*`; we colour by the leading family so the feed scans quickly.
function toneFor(eventType: string): {
  variant: 'success' | 'accent' | 'destructive' | 'outline';
} {
  const head = eventType.split(/[._]/)[0];
  switch (head) {
    case 'alert':
      return { variant: 'destructive' };
    case 'prediction':
    case 'pattern':
      return { variant: 'accent' };
    case 'memory':
      return { variant: 'success' };
    default:
      return { variant: 'outline' };
  }
}

function severityTone(sev: string): 'destructive' | 'accent' | 'outline' {
  const s = sev.toLowerCase();
  if (s === 'critical' || s === 'error' || s === 'high') return 'destructive';
  if (s === 'warning' || s === 'medium') return 'accent';
  return 'outline';
}

function EventRow({ event }: { event: MemoryEvent }) {
  const [open, setOpen] = useState(false);
  const tone = toneFor(event.eventType);
  const hasPayload =
    event.payload != null &&
    typeof event.payload === 'object' &&
    Object.keys(event.payload as object).length > 0;

  return (
    <Card>
      <CardContent className="p-3">
        <button
          type="button"
          className="flex w-full items-center gap-3 text-left"
          onClick={() => hasPayload && setOpen((o) => !o)}
        >
          <span className="text-muted-foreground">
            {hasPayload ? (
              open ? (
                <ChevronDown className="size-4" />
              ) : (
                <ChevronRight className="size-4" />
              )
            ) : (
              <span className="inline-block size-4" />
            )}
          </span>

          <Badge variant={tone.variant} className="font-mono text-[11px]">
            {event.eventType}
          </Badge>

          {event.subject && (
            <Link
              to={authenticationSession.appendProjectRoutePrefix(
                `/memory/subjects/${event.subject.kind}/${encodeURIComponent(
                  event.subject.externalId,
                )}`,
              )}
              onClick={(e) => e.stopPropagation()}
              className="truncate text-sm text-primary hover:underline"
            >
              {event.subject.kind}:{event.subject.externalId}
            </Link>
          )}

          {event.emittedByPack && (
            <span className="text-xs text-muted-foreground">
              · {event.emittedByPack}
            </span>
          )}

          <div className="ml-auto flex items-center gap-2 whitespace-nowrap">
            {event.severity && event.severity.toLowerCase() !== 'info' && (
              <Badge
                variant={severityTone(event.severity)}
                className="text-[10px]"
              >
                {event.severity}
              </Badge>
            )}
            <span className="text-xs text-muted-foreground">
              {formatUtils.formatDate(new Date(event.occurredAt))}
            </span>
          </div>
        </button>

        {open && hasPayload && (
          <pre className="mt-3 max-h-64 overflow-auto rounded-md bg-muted/50 p-3 text-xs">
            {JSON.stringify(event.payload, null, 2)}
          </pre>
        )}
      </CardContent>
    </Card>
  );
}

export default function MemoryEventsPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const [family, setFamily] = useState<string | null>(null);

  const {
    data: events = [],
    isLoading,
    isFetching,
    refetch,
  } = adminMemoryHooks.useEvents(projectId, { limit: 200 });

  // Derive the family filter chips from what actually arrived, so we never show
  // a filter that yields nothing.
  const families = useMemo(() => {
    const set = new Set<string>();
    for (const e of events) set.add(e.eventType.split(/[._]/)[0]);
    return Array.from(set).sort();
  }, [events]);

  const shown = family
    ? events.filter((e) => e.eventType.split(/[._]/)[0] === family)
    : events;

  return (
    <AdminMemoryShell>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="size-5" />
          <div>
            <h2 className="text-lg font-semibold">{t('Events')}</h2>
            <p className="text-sm text-muted-foreground">
              {t(
                'A live feed of everything happening in your memory — ingestion, supersession, merges, learned patterns, predictions, and alerts.',
              )}
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
        >
          <RefreshCw
            className={`size-4 ${isFetching ? 'animate-spin' : ''}`}
          />
          {t('Refresh')}
        </Button>
      </div>

      {families.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button
            variant={family === null ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFamily(null)}
          >
            {t('All')}
          </Button>
          {families.map((f) => (
            <Button
              key={f}
              variant={family === f ? 'default' : 'outline'}
              size="sm"
              className="capitalize"
              onClick={() => setFamily(f)}
            >
              {f}
            </Button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {t(
              'No events yet. As memories are added and curated, they will appear here.',
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {shown.map((e) => (
            <EventRow key={e.id} event={e} />
          ))}
        </div>
      )}
    </AdminMemoryShell>
  );
}
