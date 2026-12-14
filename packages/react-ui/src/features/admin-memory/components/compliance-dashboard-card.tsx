import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Activity,
  Calendar,
  Download,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import React, { useMemo } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import {
  compliancePacksApi,
  type MemoryAuditEvent,
} from '../lib/compliance-packs-api';

/**
 * Build an RFC-4180 CSV from the loaded audit events and trigger a browser
 * download — the enterprise "get the audit log out" need, client-side so it
 * needs no new endpoint. (SIEM streaming / scheduled export are a separate
 * backend follow-up.)
 */
function downloadAuditCsv(events: MemoryAuditEvent[]): void {
  const esc = (v: unknown): string => {
    const s = v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = ['id', 'created', 'actor', 'eventType', 'query', 'memoryIds', 'resultCount', 'metadata'];
  const lines = [
    header.join(','),
    ...events.map((e) =>
      [
        e.id,
        e.created,
        e.actor,
        e.eventType,
        e.query ?? '',
        (e.memoryIds ?? []).join(' '),
        e.resultCount,
        JSON.stringify(e.metadata ?? {}),
      ]
        .map(esc)
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `memory-audit-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Compliance overview for the current project.
 *
 *   - KPI strip: active packs / total audit events in window / DSR exports /
 *     DSR erasures. "DSR" events are detected heuristically (eventType
 *     contains "export" or "delete") so the dashboard works regardless of
 *     the exact taxonomy the engine uses today.
 *   - Recent activity table: last 25 audit events with actor, event type,
 *     and how many memory rows the call touched.
 *   - Event-type breakdown: small frequency table showing what's hitting
 *     the audit log most.
 *
 * Data sources:
 *   GET /v1/projects/:projectId/memory-compliance/packs
 *   GET /v1/projects/:projectId/memory-compliance-packs  (enabled per project)
 *   GET /v1/projects/:projectId/memory-compliance/audit  (limited to 200, since 30d)
 */
export function ComplianceDashboardCard({ projectId }: { projectId: string }) {
  const sinceIso = useMemo(
    () => new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    [],
  );

  const installedQuery = useQuery({
    queryKey: ['compliance-packs-installed', projectId],
    queryFn: () => compliancePacksApi.listInstalled(projectId),
  });
  const enabledQuery = useQuery({
    queryKey: ['compliance-packs-enabled', projectId],
    queryFn: () => compliancePacksApi.listEnabledForProject(projectId),
  });
  const auditQuery = useQuery({
    queryKey: ['memory-compliance-audit-30d', projectId],
    queryFn: () =>
      compliancePacksApi.listAudit(projectId, {
        since: sinceIso,
        limit: 200,
      }),
  });

  const loading =
    installedQuery.isLoading || enabledQuery.isLoading || auditQuery.isLoading;

  const events = auditQuery.data ?? [];
  const installed = installedQuery.data ?? [];
  const enabled = enabledQuery.data ?? [];
  const activePackIds = new Set(
    enabled.filter((e) => e.enabled).map((e) => e.packId),
  );

  const exportCount = events.filter((e) => isExportEvent(e.eventType)).length;
  const eraseCount = events.filter((e) => isEraseEvent(e.eventType)).length;

  const byType = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of events) {
      map.set(ev.eventType, (map.get(ev.eventType) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [events]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldCheck className="size-4" />
              {t('Compliance dashboard')}
            </CardTitle>
            <CardDescription>
              {t(
                'Pack coverage, recent data subject activity, and read-audit summary for this project (last 30 days).',
              )}
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            disabled={events.length === 0}
            onClick={() => downloadAuditCsv(events)}
          >
            <Download className="size-4" />
            {t('Export CSV')}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi
              icon={<ShieldCheck className="size-4" />}
              label={t('Active packs')}
              value={activePackIds.size}
              subtle={`${installed.length} ${t('installed')}`}
            />
            <Kpi
              icon={<Activity className="size-4" />}
              label={t('Audit events (30d)')}
              value={events.length}
              subtle={
                events.length === 200 ? t('200+ (capped)') : t('total')
              }
            />
            <Kpi
              icon={<Download className="size-4" />}
              label={t('DSR exports (30d)')}
              value={exportCount}
              accent={exportCount > 0 ? 'info' : undefined}
            />
            <Kpi
              icon={<Trash2 className="size-4" />}
              label={t('DSR erasures (30d)')}
              value={eraseCount}
              accent={eraseCount > 0 ? 'destructive' : undefined}
            />
          </div>
        )}

        {!loading && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <div className="text-xs font-medium mb-2 flex items-center gap-1.5">
                <Calendar className="size-3.5" />
                {t('Recent activity')}
              </div>
              <RecentActivityTable events={events.slice(0, 25)} />
            </div>
            <div>
              <div className="text-xs font-medium mb-2">
                {t('Event breakdown')}
              </div>
              <EventBreakdown rows={byType} />
            </div>
          </div>
        )}

        {!loading && (
          <div className="text-xs text-muted-foreground">
            {t(
              'Pack coverage and DSR counts are read at request time; refresh to pick up changes.',
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Kpi({
  icon,
  label,
  value,
  subtle,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  subtle?: string;
  accent?: 'info' | 'destructive';
}) {
  const accentClass =
    accent === 'destructive'
      ? 'text-destructive'
      : accent === 'info'
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-foreground';
  return (
    <div className="rounded-md border bg-card p-3 flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={`text-2xl font-semibold ${accentClass}`}>{value}</div>
      {subtle && (
        <div className="text-xs text-muted-foreground">{subtle}</div>
      )}
    </div>
  );
}

function RecentActivityTable({ events }: { events: MemoryAuditEvent[] }) {
  if (events.length === 0) {
    return (
      <div className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
        {t('No audit events in the last 30 days.')}
      </div>
    );
  }
  return (
    <div className="rounded-md border max-h-96 overflow-auto">
      <Table>
        <TableHeader className="sticky top-0 bg-background">
          <TableRow>
            <TableHead className="w-44 text-xs">{t('Time')}</TableHead>
            <TableHead className="text-xs">{t('Actor')}</TableHead>
            <TableHead className="text-xs">{t('Event')}</TableHead>
            <TableHead className="text-xs text-right">{t('Touched')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((ev) => (
            <TableRow key={ev.id}>
              <TableCell className="text-xs font-mono whitespace-nowrap">
                {new Date(ev.created).toLocaleString()}
              </TableCell>
              <TableCell className="text-xs font-mono truncate max-w-32">
                {ev.actor}
              </TableCell>
              <TableCell className="text-xs">
                <EventBadge eventType={ev.eventType} />
              </TableCell>
              <TableCell className="text-xs text-right text-muted-foreground">
                {ev.memoryIds?.length ?? ev.resultCount ?? 0}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function EventBreakdown({ rows }: { rows: Array<[string, number]> }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
        {t('No events.')}
      </div>
    );
  }
  const max = Math.max(...rows.map((r) => r[1]));
  return (
    <div className="rounded-md border p-2.5 flex flex-col gap-1.5">
      {rows.map(([type, count]) => (
        <div key={type} className="flex items-center gap-2">
          <EventBadge eventType={type} />
          <div className="flex-1 h-1.5 rounded bg-muted overflow-hidden">
            <div
              className="h-full bg-primary/60"
              style={{ width: `${Math.max(8, (count / max) * 100)}%` }}
            />
          </div>
          <span className="text-xs font-mono text-muted-foreground w-8 text-right">
            {count}
          </span>
        </div>
      ))}
    </div>
  );
}

function EventBadge({ eventType }: { eventType: string }) {
  if (isExportEvent(eventType)) {
    return (
      <Badge variant="outline" className="text-xs gap-1 border-blue-500/40 text-blue-700 dark:text-blue-300">
        <Download className="size-2.5" />
        {eventType}
      </Badge>
    );
  }
  if (isEraseEvent(eventType)) {
    return (
      <Badge variant="outline" className="text-xs gap-1 border-destructive/40 text-destructive">
        <Trash2 className="size-2.5" />
        {eventType}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-xs">
      {eventType}
    </Badge>
  );
}

function isExportEvent(t: string): boolean {
  const s = t.toLowerCase();
  return s.includes('export') || s.includes('art_15') || s.includes('art15');
}

function isEraseEvent(t: string): boolean {
  const s = t.toLowerCase();
  return (
    s.includes('hard_delete') ||
    s.includes('hard-delete') ||
    s.includes('erase') ||
    s.includes('art_17') ||
    s.includes('art17')
  );
}
