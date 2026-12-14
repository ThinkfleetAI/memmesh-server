import {
  BehaviorPatternKind,
  BehaviorPatternMetadata,
  ClawdbotContactEvent,
  ClawdbotMemoryItem,
  ContactBehaviorStats,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  ArrowLeft,
  Brain,
  Calendar,
  Check,
  CreditCard,
  Lightbulb,
  Mail,
  MapPin,
  Phone,
  Send,
  Sparkles,
  Truck,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingSpinner } from '@/components/ui/spinner';
import { api } from '@/lib/api';
import { latticeApi } from '@/features/lattice/lib/lattice-api';
import { authenticationSession } from '@/lib/authentication-session';

/**
 * Lattice — per-contact patterns page.
 *
 * Two-column "Memory Profile / Event Timeline" layout. Left column
 * surfaces what we know about the contact (behavior stats, key facts,
 * memories, Lattice patterns). Right column is a date-grouped event
 * timeline with colored event-type icons and source breadcrumbs.
 *
 * Backed by /lattice/contacts/:contactId/context (single round-trip,
 * includes behaviorStats aggregated server-side) + the contact's
 * /contacts/:contactId/profile endpoint for header info (name, email,
 * phone, key facts).
 */

interface ContactProfileRef {
  id: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  source?: string | null;
}

interface FactRef {
  content: string;
  importance?: number | null;
}

interface ContactProfileResponse {
  profile: {
    contact: ContactProfileRef;
    facts?: FactRef[];
  } | null;
}

export function LatticeContactPage() {
  const projectId = authenticationSession.getProjectId() ?? '';
  const { contactId = '' } = useParams<{ contactId: string }>();

  const contextQuery = useQuery({
    queryKey: ['lattice-contact-context', projectId, contactId],
    queryFn: () =>
      latticeApi.getContactContext(projectId, contactId, {
        eventsLimit: 50,
        memoriesLimit: 20,
        graphHops: 1,
      }),
    enabled: projectId.length > 0 && contactId.length > 0,
  });

  const profileQuery = useQuery({
    queryKey: ['lattice-contact-profile', projectId, contactId],
    queryFn: () =>
      api.get<ContactProfileResponse>(
        `/v1/projects/${projectId}/contacts/${contactId}/profile`,
      ),
    enabled: projectId.length > 0 && contactId.length > 0,
    retry: false,
  });

  const stats = (contextQuery.data?.behaviorStats ?? null) as ContactBehaviorStats | null;
  const contact = profileQuery.data?.profile?.contact ?? null;
  const facts = profileQuery.data?.profile?.facts ?? [];

  return (
    <div className="flex-col w-full">
      <DashboardPageHeader
        title={t('Contact')}
        description={t('Memory profile + event timeline for this contact.')}
      />

      <div className="container mx-auto p-4 space-y-4">
        <Link
          to={authenticationSession.appendProjectRoutePrefix('/lattice-break-queue')}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
        >
          <ArrowLeft className="size-3" />
          {t('Back to Break Queue')}
        </Link>

        <ContactHeader
          contact={contact}
          stats={stats}
          isLoading={profileQuery.isPending}
        />

        {contextQuery.isPending ? (
          <Card>
            <CardContent className="py-12 flex justify-center">
              <LoadingSpinner />
            </CardContent>
          </Card>
        ) : contextQuery.isError ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-destructive">
              {contextQuery.error instanceof Error
                ? contextQuery.error.message
                : t('Failed to load contact context')}
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* ─── Left column: Memory Profile ──────────────────────── */}
            <div className="space-y-4">
              <SectionLabel>{t('Memory Profile')}</SectionLabel>
              <BehavioralPatternsCard stats={stats} />
              <ActivePatternsCard
                patterns={(contextQuery.data?.activePatterns ?? []) as unknown[]}
              />
              <KeyFactsCard facts={facts} />
              <AllMemoriesCard
                memories={(contextQuery.data?.recentMemories ?? []) as ClawdbotMemoryItem[]}
              />
            </div>

            {/* ─── Right column: Event Timeline ─────────────────────── */}
            <div className="space-y-4">
              <SectionLabel>{t('Event Timeline')}</SectionLabel>
              <EventTimelineCard
                events={(contextQuery.data?.recentEvents ?? []) as ClawdbotContactEvent[]}
              />
            </div>
          </div>
        )}

        {/* Full-width engagement activity below the two-column split. */}
        {contextQuery.data ? (
          <EngagementActivityCard
            events={(contextQuery.data?.recentEvents ?? []) as ClawdbotContactEvent[]}
          />
        ) : null}
      </div>
    </div>
  );
}

// ─── Header ─────────────────────────────────────────────────────────

function ContactHeader({
  contact,
  stats,
  isLoading,
}: {
  contact: ContactProfileRef | null;
  stats: ContactBehaviorStats | null;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-6 flex justify-center">
          <LoadingSpinner />
        </CardContent>
      </Card>
    );
  }
  if (!contact) {
    return null;
  }
  return (
    <Card>
      <CardContent className="py-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex-1 min-w-0">
            <div className="text-lg font-semibold">
              {contact.name || t('Unnamed contact')}
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1 flex-wrap">
              {contact.email ? (
                <span className="inline-flex items-center gap-1">
                  <Mail className="size-3" /> {contact.email}
                </span>
              ) : null}
              {contact.phone ? (
                <span className="inline-flex items-center gap-1">
                  <Phone className="size-3" /> {contact.phone}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {contact.source ? (
              <Badge variant="outline" className="text-[10px] font-mono">
                {contact.source}
              </Badge>
            ) : null}
            {stats && stats.totalEvents > 0 ? (
              <Badge variant="outline" className="text-[10px]">
                {t('active')}
              </Badge>
            ) : null}
            {stats && stats.lifetimeValue > 0 ? (
              <Badge variant="outline" className="text-[10px] font-mono">
                {formatCurrency(stats.lifetimeValue, stats.currency)}
              </Badge>
            ) : null}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Section label (small caps above each column) ─────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium px-1">
      {children}
    </div>
  );
}

// ─── Behavioral Patterns metric grid (scrollable) ─────────────────

function BehavioralPatternsCard({ stats }: { stats: ContactBehaviorStats | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <TrendingUp className="size-4" />
          {t('Behavioral Patterns')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!stats ? (
          <div className="text-xs text-muted-foreground py-2">
            {t('Stats not yet computed for this contact.')}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-3 max-h-[280px] overflow-y-auto pr-1">
            <Metric
              icon={<TrendingUp className="size-3.5 text-muted-foreground" />}
              label={t('Total orders')}
              value={String(stats.totalOrders)}
            />
            <Metric
              icon={<CreditCard className="size-3.5 text-muted-foreground" />}
              label={t('Avg order')}
              value={
                stats.avgOrderValue != null
                  ? formatCurrency(stats.avgOrderValue, stats.currency)
                  : '—'
              }
            />
            <Metric
              icon={<Calendar className="size-3.5 text-muted-foreground" />}
              label={t('Frequency')}
              value={stats.frequencyLabel ?? '—'}
            />
            <Metric
              icon={<Calendar className="size-3.5 text-muted-foreground" />}
              label={t('Usual day')}
              value={stats.usualWeekday ?? '—'}
            />
            <Metric
              icon={<Calendar className="size-3.5 text-muted-foreground" />}
              label={t('Days since last order')}
              value={
                stats.daysSinceLastOrder != null ? String(stats.daysSinceLastOrder) : '—'
              }
            />
            <Metric
              icon={<Calendar className="size-3.5 text-muted-foreground" />}
              label={t('Days since last event')}
              value={
                stats.daysSinceLastEvent != null ? String(stats.daysSinceLastEvent) : '—'
              }
            />
            <Metric
              icon={<CreditCard className="size-3.5 text-muted-foreground" />}
              label={t('Lifetime value')}
              value={formatCurrency(stats.lifetimeValue, stats.currency)}
            />
            <Metric
              icon={<TrendingUp className="size-3.5 text-muted-foreground" />}
              label={t('Total events')}
              value={String(stats.totalEvents)}
            />
            <Metric
              icon={<Calendar className="size-3.5 text-muted-foreground" />}
              label={t('Avg days between orders')}
              value={
                stats.avgDaysBetweenOrders != null
                  ? `${stats.avgDaysBetweenOrders}d`
                  : '—'
              }
            />
            <Metric
              icon={<Calendar className="size-3.5 text-muted-foreground" />}
              label={t('First seen')}
              value={
                stats.firstSeenAt
                  ? new Date(stats.firstSeenAt).toLocaleDateString()
                  : '—'
              }
            />
            <Metric
              icon={<Calendar className="size-3.5 text-muted-foreground" />}
              label={t('Last seen')}
              value={
                stats.lastSeenAt
                  ? new Date(stats.lastSeenAt).toLocaleDateString()
                  : '—'
              }
            />
            <Metric
              icon={<MapPin className="size-3.5 text-muted-foreground" />}
              label={t('Channels')}
              value={
                stats.activeChannels.length > 0
                  ? stats.activeChannels.join(', ')
                  : '—'
              }
            />
            <Metric
              icon={<Zap className="size-3.5 text-muted-foreground" />}
              label={t('Active patterns')}
              value={String(stats.patternCount)}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Metric({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2 min-w-0">
      <div className="size-7 rounded-md border bg-muted/20 flex items-center justify-center shrink-0 mt-0.5">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-wide text-muted-foreground truncate">
          {label}
        </div>
        <div className="text-sm font-semibold truncate" title={value}>
          {value}
        </div>
      </div>
    </div>
  );
}

// ─── Lattice patterns (compact list under Behavioral Patterns) ───

interface ActivePatternRow extends BehaviorPatternMetadata {
  memoryId?: string;
}

function ActivePatternsCard({ patterns }: { patterns: unknown[] }) {
  const rows = patterns as ActivePatternRow[];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Zap className="size-4" />
          {t('Active patterns ({n})', { n: rows.length })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="text-sm text-muted-foreground py-4 text-center">
            {t('No patterns yet — needs more event history before the extractor produces results.')}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-[320px] overflow-y-auto pr-1">
            {rows.map((p) => (
              <PatternRowCard
                key={p.memoryId ?? `${p.patternKind}-${p.contactId}`}
                pattern={p}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PatternRowCard({ pattern }: { pattern: ActivePatternRow }) {
  const confidencePct = Math.round((pattern.confidence ?? 0) * 100);
  const cadence = formatCadence(pattern);
  const aov = pattern.averageOrderValue;
  const offer = pattern.suggestedOffer;
  const cur = pattern.averageOrderCurrency ?? offer?.currency ?? 'USD';
  return (
    <div className="border rounded-md p-3 flex flex-col gap-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium">{cadence}</div>
          {pattern.productExternalIds && pattern.productExternalIds.length > 0 ? (
            <div className="text-xs text-muted-foreground mt-0.5">
              {t('Products:')} {pattern.productExternalIds.join(', ')}
            </div>
          ) : null}
        </div>
        <div className="text-right shrink-0 text-xs">
          {aov !== undefined && aov > 0 ? (
            <div className="font-semibold">{formatCurrency(aov, cur)}</div>
          ) : null}
          {offer ? (
            <div className="text-muted-foreground mt-0.5">
              {t('Offer:')} {formatCurrency(offer.amount, offer.currency)}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
        <Badge variant="outline" className="font-mono">
          {pattern.patternKind}
        </Badge>
        <Badge variant="outline">{t('{n}% confidence', { n: confidencePct })}</Badge>
        {(pattern.consecutiveMisses ?? 0) > 0 ? (
          <Badge
            variant={(pattern.consecutiveMisses ?? 0) >= 3 ? 'destructive' : 'outline'}
          >
            {t('{n} consecutive misses', { n: pattern.consecutiveMisses })}
          </Badge>
        ) : null}
      </div>
    </div>
  );
}

// ─── Key Facts ─────────────────────────────────────────────────────

function KeyFactsCard({ facts }: { facts: FactRef[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Lightbulb className="size-4" />
          {t('Key Facts')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {facts.length === 0 ? (
          <div className="text-sm text-muted-foreground py-2 text-center">
            {t('No facts captured yet for this contact.')}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5 max-h-[240px] overflow-y-auto pr-1">
            {facts.map((f, i) => (
              <div key={i} className="flex items-start gap-2 text-xs">
                <div className="size-5 rounded-full border bg-muted/20 flex items-center justify-center shrink-0 text-[10px] font-mono">
                  {f.importance ?? '·'}
                </div>
                <div className="flex-1 min-w-0">{f.content}</div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── All Memories ──────────────────────────────────────────────────

function AllMemoriesCard({ memories }: { memories: ClawdbotMemoryItem[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Brain className="size-4" />
          {t('All Memories ({n})', { n: memories.length })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {memories.length === 0 ? (
          <div className="text-sm text-muted-foreground py-2 text-center">
            {t('No memories scoped to this contact yet.')}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-[320px] overflow-y-auto pr-1">
            {memories.map((m) => (
              <div
                key={m.id}
                className="border rounded-md p-2 text-xs flex flex-col gap-1"
              >
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {m.type}
                  </Badge>
                  {typeof (m as { confidence?: number }).confidence === 'number' ? (
                    <Badge variant="outline" className="text-[10px]">
                      {Math.round(((m as { confidence?: number }).confidence ?? 0) * 100)}%
                    </Badge>
                  ) : null}
                </div>
                <div>{m.content}</div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Event Timeline (date-grouped, colored icons, source breadcrumb)

function EventTimelineCard({ events }: { events: ClawdbotContactEvent[] }) {
  const grouped = groupEventsByDay(events);
  return (
    <Card>
      <CardContent className="py-4">
        {events.length === 0 ? (
          <div className="text-sm text-muted-foreground py-4 text-center">
            {t('No events yet.')}
          </div>
        ) : (
          <div className="flex flex-col gap-5 max-h-[800px] overflow-y-auto pr-1">
            {grouped.map((group) => (
              <div key={group.key} className="flex flex-col gap-3">
                <div className="text-xs text-muted-foreground font-medium">
                  {group.label}
                </div>
                <div className="flex flex-col gap-3">
                  {group.events.map((e) => (
                    <TimelineEvent key={e.id} event={e} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TimelineEvent({ event }: { event: ClawdbotContactEvent }) {
  const visual = eventVisual(event.eventType);
  const badgeKind = eventBadge(event.eventType);
  return (
    <div className="flex items-start gap-3">
      <div
        className={`size-8 rounded-full flex items-center justify-center shrink-0 ${visual.bg}`}
      >
        {visual.icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">{event.eventType}</span>
          {badgeKind ? (
            <Badge
              variant="outline"
              className={`text-[10px] ${badgeKind.className}`}
            >
              {badgeKind.label}
            </Badge>
          ) : null}
        </div>
        {event.title || event.description ? (
          <div className="text-xs text-muted-foreground mt-0.5 truncate">
            {event.description || event.title}
          </div>
        ) : null}
        <div className="text-[10px] text-muted-foreground mt-1">
          {new Date(event.occurredAt).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          })}
          {event.source ? <> · {t('via')} {event.source}</> : null}
        </div>
      </div>
    </div>
  );
}

interface DayGroup {
  key: string;
  label: string;
  events: ClawdbotContactEvent[];
}

function groupEventsByDay(events: ClawdbotContactEvent[]): DayGroup[] {
  const groups = new Map<string, ClawdbotContactEvent[]>();
  for (const e of events) {
    const d = new Date(e.occurredAt);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const arr = groups.get(key) ?? [];
    arr.push(e);
    groups.set(key, arr);
  }
  return Array.from(groups.entries()).map(([key, arr]) => {
    const d = new Date(arr[0].occurredAt);
    return {
      key,
      label: d.toLocaleDateString(undefined, {
        month: 'numeric',
        day: 'numeric',
        year: 'numeric',
      }),
      events: arr,
    };
  });
}

interface EventVisual {
  icon: React.ReactNode;
  bg: string;
}

function eventVisual(eventType: string): EventVisual {
  const t = eventType.toLowerCase();
  if (t.includes('delivery')) {
    return {
      icon: <Truck className="size-4 text-orange-700" />,
      bg: 'bg-orange-100/60 border border-orange-200',
    };
  }
  if (t.includes('order_completed') || t.includes('purchase') || t.includes('payment')) {
    return {
      icon: <CreditCard className="size-4 text-emerald-700" />,
      bg: 'bg-emerald-100/60 border border-emerald-200',
    };
  }
  if (t.includes('order')) {
    return {
      icon: <Zap className="size-4 text-orange-700" />,
      bg: 'bg-orange-100/60 border border-orange-200',
    };
  }
  if (t.includes('pattern_break')) {
    return {
      icon: <Sparkles className="size-4 text-amber-700" />,
      bg: 'bg-amber-100/60 border border-amber-200',
    };
  }
  if (t.includes('pattern_at_risk')) {
    return {
      icon: <Sparkles className="size-4 text-blue-700" />,
      bg: 'bg-blue-100/60 border border-blue-200',
    };
  }
  if (t.includes('points')) {
    return {
      icon: <CreditCard className="size-4 text-emerald-700" />,
      bg: 'bg-emerald-100/60 border border-emerald-200',
    };
  }
  return {
    icon: <Zap className="size-4 text-muted-foreground" />,
    bg: 'bg-muted/40 border',
  };
}

interface EventBadge {
  label: string;
  className: string;
}

function eventBadge(eventType: string): EventBadge | null {
  const t = eventType.toLowerCase();
  if (t.includes('order_completed') || t.includes('purchase') || t.includes('payment')) {
    return { label: 'purchase', className: 'border-emerald-300 text-emerald-700' };
  }
  if (t === 'tier_changed') {
    return { label: 'tier', className: 'border-amber-300 text-amber-700' };
  }
  if (t === 'pattern_break') {
    return { label: 'pattern break', className: 'border-amber-300 text-amber-700' };
  }
  if (t === 'pattern_at_risk') {
    return { label: 'at risk', className: 'border-blue-300 text-blue-700' };
  }
  return { label: 'custom', className: '' };
}

// ─── Engagement activity (full-width below the two-column split) ─

function EngagementActivityCard({ events }: { events: ClawdbotContactEvent[] }) {
  const engagementEvents = events.filter((e) => {
    if (e.eventType === 'pattern_break' || e.eventType === 'pattern_at_risk') return true;
    if (e.engagementRuleId) return true;
    return false;
  });

  let winbacksSent = 0;
  let patternBreaks = 0;
  let preEmptiveFires = 0;
  let ruleFires = 0;
  for (const e of engagementEvents) {
    if (e.eventType === 'pattern_break') {
      patternBreaks++;
      if (readWinbackChannel(e.eventData) != null) winbacksSent++;
    }
    if (e.eventType === 'pattern_at_risk') preEmptiveFires++;
    if (e.engagementRuleId) ruleFires++;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Send className="size-4" />
          {t('Engagement activity ({n})', { n: engagementEvents.length })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {engagementEvents.length === 0 ? (
          <div className="text-sm text-muted-foreground py-4 text-center">
            {t('No engagement activity for this contact yet — no winbacks sent, no pattern fires, no rule executions.')}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5 text-[10px] text-muted-foreground pb-1">
              <Badge variant="outline">{t('{n} winbacks sent', { n: winbacksSent })}</Badge>
              <Badge variant="outline">{t('{n} pattern breaks', { n: patternBreaks })}</Badge>
              <Badge variant="outline">
                {t('{n} pre-emptive predictions', { n: preEmptiveFires })}
              </Badge>
              <Badge variant="outline">{t('{n} rule executions', { n: ruleFires })}</Badge>
            </div>
            {engagementEvents.slice(0, 10).map((e) => (
              <EngagementEventRow key={e.id} event={e} />
            ))}
            {engagementEvents.length > 10 ? (
              <div className="text-[10px] text-muted-foreground text-center pt-1">
                {t('Showing 10 of {n}', { n: engagementEvents.length })}
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function EngagementEventRow({ event }: { event: ClawdbotContactEvent }) {
  const winbackChannel = readWinbackChannel(event.eventData);
  const isPatternBreak = event.eventType === 'pattern_break';
  const isPatternAtRisk = event.eventType === 'pattern_at_risk';
  return (
    <div className="border rounded-md p-2 flex items-start justify-between gap-2 text-xs">
      <div className="flex-1 min-w-0">
        <div className="font-medium truncate flex items-center gap-1.5">
          {isPatternBreak ? <Sparkles className="size-3 text-amber-500" /> : null}
          {isPatternAtRisk ? <Sparkles className="size-3 text-blue-500" /> : null}
          {event.title}
        </div>
        {winbackChannel ? (
          <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-emerald-700 border border-emerald-300 rounded px-1.5 py-0.5">
            <Check className="size-3" />
            {t('Winback sent · {channel}', { channel: winbackChannel })}
          </div>
        ) : null}
      </div>
      <div className="text-right shrink-0">
        <Badge variant="outline" className="font-mono text-[10px]">
          {event.eventType}
        </Badge>
        <div className="text-[10px] text-muted-foreground mt-0.5">
          {new Date(event.occurredAt).toLocaleString()}
        </div>
      </div>
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────

function readWinbackChannel(eventData: unknown): string | null {
  if (!eventData || typeof eventData !== 'object') return null;
  const w = (eventData as Record<string, unknown>).winback;
  if (!w || typeof w !== 'object') return null;
  const ch = (w as Record<string, unknown>).channel;
  return typeof ch === 'string' ? ch : null;
}

function formatCadence(p: ActivePatternRow): string {
  const cad = p.cadence;
  switch (p.patternKind) {
    case BehaviorPatternKind.RECURRING_PURCHASE:
      return cad?.periodDays
        ? t('Buys every ~{n} days', { n: cad.periodDays })
        : t('Recurring purchase');
    case BehaviorPatternKind.DAY_OF_WEEK: {
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      return cad?.dayOfWeek != null
        ? t('Tends to purchase on {day}', { day: days[cad.dayOfWeek] })
        : t('Day-of-week pattern');
    }
    case BehaviorPatternKind.TIME_OF_DAY:
      return cad?.timeOfDayLocal
        ? t('Tends to purchase around {time}', { time: cad.timeOfDayLocal })
        : t('Time-of-day pattern');
    case BehaviorPatternKind.PRODUCT_PREFERENCE:
      return t('Product preference');
    case BehaviorPatternKind.BUNDLE:
      return t('Bundle co-occurrence');
    case BehaviorPatternKind.SEND_TIME_PREFERENCE:
      return cad?.timeOfDayLocal
        ? t('Engages most around {time}', { time: cad.timeOfDayLocal })
        : t('Send-time preference');
    case BehaviorPatternKind.CHANNEL_PREFERENCE:
      return t('Channel preference');
    case BehaviorPatternKind.CHURN_RISK:
      return t('Churn risk signal');
    case BehaviorPatternKind.PRICE_SENSITIVITY:
      return t('Price-sensitive segment');
    default:
      return p.patternKind;
  }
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
