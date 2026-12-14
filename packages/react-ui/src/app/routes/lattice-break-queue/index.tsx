import {
  BehaviorPatternKind,
  ClawdbotContactEvent,
  ContactEventType,
  PatternBreakEventData,
} from '@activepieces/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { AlertTriangle, Check, ExternalLink, Filter, RefreshCcw, Sparkles, TrendingDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { OfferCopyDialog } from '@/features/lattice/components/offer-copy-dialog';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LoadingSpinner } from '@/components/ui/spinner';
import { api } from '@/lib/api';

// engagement-rules feature dir was stripped along with the rule
// runtime; inline the minimal client surface the break queue needs.
const contactEventApi = {
    async list(projectId: string, params: { eventType?: string; since?: string; limit?: number }) {
        const search = new URLSearchParams();
        if (params.eventType) search.set('eventType', params.eventType);
        if (params.since) search.set('since', params.since);
        if (params.limit) search.set('limit', String(params.limit));
        const qs = search.toString();
        return api.get<ClawdbotContactEvent[]>(
            `/v1/projects/${projectId}/contact-events${qs ? `?${qs}` : ''}`,
        );
    },
};
import { authenticationSession } from '@/lib/authentication-session';

/**
 * Lattice — operator break queue.
 *
 * Lists recently emitted PATTERN_BREAK contact events for the current
 * project, ranked by predicted revenue at risk descending. Operators
 * use this to focus their day on the highest-recovery-potential
 * customers without scanning a chronological event log.
 *
 * Backend reused as-is: the existing /v1/projects/:projectId/contact-events
 * endpoint filtered to eventType=pattern_break. The revenue-at-risk
 * field lives on event.eventData (the PatternBreakEventData shape from
 * PR 7) — we read it client-side to sort.
 *
 * Filters today: time range + pattern kind. Future surfaces:
 *   - "Mark handled" → adds tag to contact + hides locally
 *   - "Send winback" → triggers an engagement rule with the right
 *     template (depends on per-rule templates being plumbed)
 *   - Bulk-select + bulk-action
 */

const TIME_RANGE_OPTIONS: ReadonlyArray<{ value: TimeRange; label: string; ms: number | null }> = [
  { value: 'last_24h', label: 'Last 24 hours', ms: 24 * 60 * 60 * 1000 },
  { value: 'last_7d', label: 'Last 7 days', ms: 7 * 24 * 60 * 60 * 1000 },
  { value: 'last_30d', label: 'Last 30 days', ms: 30 * 24 * 60 * 60 * 1000 },
  { value: 'all', label: 'All time', ms: null },
] as const;

type TimeRange = 'last_24h' | 'last_7d' | 'last_30d' | 'all';

const KIND_FILTER_NONE = '__none__';

export function LatticeBreakQueuePage() {
  const projectId = authenticationSession.getProjectId() ?? '';
  const [timeRange, setTimeRange] = useState<TimeRange>('last_7d');
  const [kindFilter, setKindFilter] = useState<string>(KIND_FILTER_NONE);

  const since = useMemo(() => {
    const opt = TIME_RANGE_OPTIONS.find((o) => o.value === timeRange);
    if (!opt || opt.ms === null) return undefined;
    return new Date(Date.now() - opt.ms).toISOString();
  }, [timeRange]);

  const breaksQuery = useQuery({
    queryKey: ['lattice-break-queue', projectId, since],
    queryFn: () =>
      contactEventApi.list(projectId, {
        eventType: ContactEventType.PATTERN_BREAK,
        since,
        // Pull a generous slice — operators want everything in window.
        // The contact-event endpoint caps at 100 server-side; this maxes it.
        limit: 100,
      }),
    enabled: projectId.length > 0,
  });

  // Decode + sort. Pattern-break payload shape comes from PR 7's
  // PatternBreakEventData. Sort by revenueAtRisk desc (operator focus
  // = highest recovery potential first); fall back to occurredAt for
  // events with no revenue baked in.
  const ranked: BreakRow[] = useMemo(() => {
    const events = breaksQuery.data ?? [];
    return events
      .map(parseBreakEvent)
      .filter((row) => kindFilter === KIND_FILTER_NONE || row.payload?.patternKind === kindFilter)
      .sort((a, b) => {
        const revA = a.payload?.revenueAtRisk ?? 0;
        const revB = b.payload?.revenueAtRisk ?? 0;
        if (revB !== revA) return revB - revA;
        return Date.parse(b.event.occurredAt) - Date.parse(a.event.occurredAt);
      });
  }, [breaksQuery.data, kindFilter]);

  const totalAtRisk = useMemo(
    () =>
      ranked.reduce((sum, r) => sum + (r.payload?.revenueAtRisk ?? 0), 0),
    [ranked],
  );
  const currency = ranked.find((r) => r.payload?.revenueAtRiskCurrency)?.payload?.revenueAtRiskCurrency ?? 'USD';

  return (
    <div className="flex-col w-full">
      <DashboardPageHeader
        title={t('Break Queue')}
        description={t(
          'Recently broken behavior patterns — ranked by predicted revenue at risk. Win back the highest-impact customers first.',
        )}
      />

      <div className="container mx-auto p-4 space-y-4">
        <Card>
          <CardContent className="pt-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
              <FilterSelect
                label={t('Time range')}
                icon={<Filter className="size-3.5" />}
                value={timeRange}
                onValueChange={(v) => setTimeRange(v as TimeRange)}
                options={TIME_RANGE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
              />
              <FilterSelect
                label={t('Pattern kind')}
                value={kindFilter}
                onValueChange={setKindFilter}
                options={[
                  { value: KIND_FILTER_NONE, label: t('Any kind') },
                  ...Object.values(BehaviorPatternKind).map((k) => ({
                    value: k,
                    label: k,
                  })),
                ]}
              />
            </div>
            <Button
              variant="outline"
              onClick={() => breaksQuery.refetch()}
              disabled={breaksQuery.isFetching}
            >
              {breaksQuery.isFetching ? (
                <LoadingSpinner className="size-4" />
              ) : (
                <RefreshCcw className="size-4" />
              )}
              <span className="ml-1.5">{t('Refresh')}</span>
            </Button>
          </CardContent>
        </Card>

        <SummaryStrip count={ranked.length} totalAtRisk={totalAtRisk} currency={currency} />

        <ResultsList
          isPending={breaksQuery.isPending}
          isError={breaksQuery.isError}
          error={breaksQuery.error}
          rows={ranked}
        />
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  icon,
  value,
  onValueChange,
  options,
}: {
  label: string;
  icon?: React.ReactNode;
  value: string;
  onValueChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground flex items-center gap-1">
        {icon}
        {label}
      </Label>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger className="h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function SummaryStrip({
  count,
  totalAtRisk,
  currency,
}: {
  count: number;
  totalAtRisk: number;
  currency: string;
}) {
  if (count === 0) return null;
  return (
    <Card>
      <CardContent className="py-3 flex items-center justify-between text-sm">
        <div className="flex items-center gap-1.5">
          <TrendingDown className="size-4 text-rose-500" />
          <span className="font-medium">{t('{n} breaks in queue', { n: count })}</span>
        </div>
        <div className="text-muted-foreground">
          {t('Total revenue at risk:')}{' '}
          <span className="font-semibold text-foreground">
            {formatCurrency(totalAtRisk, currency)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function ResultsList({
  isPending,
  isError,
  error,
  rows,
}: {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  rows: BreakRow[];
}) {
  if (isPending) {
    return (
      <Card>
        <CardContent className="py-12 flex justify-center">
          <LoadingSpinner />
        </CardContent>
      </Card>
    );
  }
  if (isError) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-destructive">
          {error instanceof Error ? error.message : t('Failed to load break queue')}
        </CardContent>
      </Card>
    );
  }
  if (rows.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 flex flex-col items-center gap-2 text-center text-muted-foreground">
          <AlertTriangle className="size-8 opacity-50" />
          <div className="text-sm">
            {t('No pattern breaks in this window. Lattice extracted patterns are holding — keep at it.')}
          </div>
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row) => (
        <BreakRowCard key={row.event.id} row={row} />
      ))}
    </div>
  );
}

function BreakRowCard({ row }: { row: BreakRow }) {
  const { event, payload } = row;
  const revenue = payload?.revenueAtRisk ?? null;
  const currency = payload?.revenueAtRiskCurrency ?? 'USD';
  const offer = payload?.suggestedOffer ?? null;
  const misses = payload?.consecutiveMisses ?? 0;
  const winback = readWinback(event.eventData);
  const [copyOpen, setCopyOpen] = useState(false);
  const projectId = authenticationSession.getProjectId() ?? '';
  const queryClient = useQueryClient();
  return (
    <Card>
      <CardContent className="py-3 flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium truncate">{event.title}</div>
            {event.description ? (
              <div className="text-xs text-muted-foreground mt-0.5">{event.description}</div>
            ) : null}
          </div>
          <div className="text-right shrink-0">
            {revenue !== null ? (
              <div className="text-sm font-semibold text-rose-600">
                {formatCurrency(revenue, currency)}
                <span className="text-xs text-muted-foreground font-normal ml-1">at risk</span>
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">{t('No revenue baked')}</div>
            )}
            {offer ? (
              <div className="text-xs text-muted-foreground mt-0.5">
                {t('Suggested offer:')}{' '}
                <span className="font-medium">{formatCurrency(offer.amount, offer.currency)}</span>
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
          {payload?.patternKind ? (
            <Badge variant="outline" className="font-mono">
              {payload.patternKind}
            </Badge>
          ) : null}
          {misses > 0 ? (
            <Badge variant={misses >= 3 ? 'destructive' : 'outline'}>
              {t('{n} consecutive misses', { n: misses })}
            </Badge>
          ) : null}
          <span>{new Date(event.occurredAt).toLocaleString()}</span>
          <span className="font-mono opacity-60">· {event.contactId}</span>
          <div className="ml-auto flex items-center gap-3">
            {winback ? (
              <Badge variant="outline" className="text-[10px] gap-1 text-emerald-700 border-emerald-300">
                <Check className="size-3" />
                {t('Sent')} · {winback.channel}
              </Badge>
            ) : (
              <button
                type="button"
                onClick={() => setCopyOpen(true)}
                className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                <Sparkles className="size-3" />
                {t('Suggest winback')}
              </button>
            )}
            <Link
              to={authenticationSession.appendProjectRoutePrefix(`/lattice-contacts/${event.contactId}`)}
              className="text-xs text-primary hover:underline flex items-center gap-1"
            >
              {t('View patterns')}
              <ExternalLink className="size-3" />
            </Link>
          </div>
        </div>
      </CardContent>
      <OfferCopyDialog
        open={copyOpen}
        onOpenChange={setCopyOpen}
        eventId={event.id}
        patternSummary={event.title}
        onSent={() => {
          // Invalidate the broad break-queue key so any active filter
          // refetches and the row picks up its new winback state.
          void queryClient.invalidateQueries({ queryKey: ['lattice-break-queue', projectId] });
        }}
      />
    </Card>
  );
}

function readWinback(eventData: unknown): { channel: string; sentAt: string } | null {
  if (!eventData || typeof eventData !== 'object') return null;
  const w = (eventData as Record<string, unknown>).winback;
  if (!w || typeof w !== 'object') return null;
  const wb = w as Record<string, unknown>;
  if (typeof wb.channel !== 'string' || typeof wb.sentAt !== 'string') return null;
  return { channel: wb.channel, sentAt: wb.sentAt };
}

// ─── Helpers ─────────────────────────────────────────────────────────

interface BreakRow {
  event: ClawdbotContactEvent;
  payload: PatternBreakEventData | null;
}

function parseBreakEvent(event: ClawdbotContactEvent): BreakRow {
  const raw = event.eventData;
  if (!raw || typeof raw !== 'object') return { event, payload: null };
  // Best-effort decode — the eventData JSONB shape is opaque on the
  // shared type. We trust monitor-side validation rather than re-validating
  // here; missing fields fall back to display "—" or skip rendering.
  return { event, payload: raw as PatternBreakEventData };
}

function formatCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  }
  catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
