import { useMutation, useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Activity,
  AlertTriangle,
  Brain,
  Clock,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import React, { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Skeleton } from '@/components/ui/skeleton';
import { formatUtils } from '@/lib/utils';

import {
  contextApi,
  predictionsApi,
  type ContextBundle,
  type ContextPrediction,
  type RiskIndicator,
  type UpcomingPrediction,
} from '../lib/context-api';
import { V2PredictPanel } from './v2-predict-panel';

const SUBJECT_KINDS = ['contact', 'user', 'team', 'workspace', 'service', 'patient', 'account'];

export function PredictionsTab({ projectId }: { projectId: string }) {
  const [subjectKind, setSubjectKind] = useState('contact');
  const [externalId, setExternalId] = useState('');
  const [bundle, setBundle] = useState<ContextBundle | null>(null);
  // The drill-in (profile + risks + predictions) opens in a modal so it's
  // front-and-center instead of rendering far down the page.
  const [open, setOpen] = useState(false);

  const upcoming = useQuery({
    queryKey: ['lattice-upcoming-predictions', projectId],
    queryFn: () => predictionsApi.listUpcoming(projectId, { withinDays: 60, overdueDays: 30, limit: 200 }),
  });

  const build = useMutation({
    mutationFn: async (override?: { kind: string; externalId: string }) =>
      contextApi.build(projectId, {
        subject: override ?? { kind: subjectKind, externalId: externalId.trim() },
        maxTokens: 4000,
        predictionLimit: 20,
        memoryLimit: 10,
      }),
    onSuccess: (data) => setBundle(data),
  });

  const openSubject = (subject: { kind: string; externalId: string }) => {
    setSubjectKind(subject.kind);
    setExternalId(subject.externalId);
    setBundle(null);
    setOpen(true);
    build.mutate(subject);
  };

  const buildForForm = () => {
    setBundle(null);
    setOpen(true);
    build.mutate(undefined);
  };

  const canBuild = externalId.trim().length > 0;

  return (
    <div className="flex flex-col gap-6">
      <V2PredictPanel projectId={projectId} />

      <UpcomingPredictionsCard
        loading={upcoming.isLoading}
        rows={upcoming.data?.predictions ?? []}
        onSelect={openSubject}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t('Look up a specific subject')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-[200px_1fr_auto] gap-3 items-end">
            <div className="grid gap-2">
              <Label htmlFor="subject-kind">{t('Subject kind')}</Label>
              <Select value={subjectKind} onValueChange={setSubjectKind}>
                <SelectTrigger id="subject-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUBJECT_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      <span className="capitalize">{k}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="external-id">{t('External id')}</Label>
              <Input
                id="external-id"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
                placeholder="e.g. sarah-pizza"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canBuild) buildForForm();
                }}
              />
            </div>
            <Button
              onClick={buildForForm}
              disabled={!canBuild || build.isPending}
            >
              <Sparkles className="size-4 mr-1.5" />
              {build.isPending ? t('Building...') : t('Build context')}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setBundle(null);
        }}
      >
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4" />
              {t('Subject context')}
              <span className="font-mono text-sm text-muted-foreground">
                {subjectKind}/{externalId}
              </span>
            </DialogTitle>
            <DialogDescription>
              {t('Profile, active risks, and next-expected events for this subject.')}
            </DialogDescription>
          </DialogHeader>

          {build.isPending ? (
            <PredictionsSkeleton />
          ) : build.isError ? (
            <p className="text-sm text-rose-600">
              {String((build.error as Error)?.message ?? build.error)}
            </p>
          ) : bundle ? (
            <BundleView bundle={bundle} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UpcomingPredictionsCard({
  loading,
  rows,
  onSelect,
}: {
  loading: boolean;
  rows: UpcomingPrediction[];
  onSelect: (subject: { kind: string; externalId: string }) => void;
}) {
  const overdueCount = rows.filter((r) => r.status === 'overdue').length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Clock className="size-4" />
          {t('Upcoming events across all subjects')}
          {overdueCount > 0 && (
            <Badge variant="destructive" className="ml-1">
              {overdueCount} {t('overdue')}
            </Badge>
          )}
          {!loading && rows.length > 0 && (
            <Badge variant="outline" className="ml-auto">
              {rows.length} {t('total')}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid gap-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t(
              'No upcoming or overdue events. Predictions appear here once subjects have behavior_pattern memories with metadata.nextExpectedAt set.',
            )}
          </p>
        ) : (
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.patternId}>
                <button
                  onClick={() => onSelect(r.subject)}
                  className="w-full text-left py-2.5 px-2 -mx-2 hover:bg-accent rounded transition-colors flex items-start gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <Badge
                        variant={r.status === 'overdue' ? 'destructive' : 'outline'}
                        className="text-xs"
                      >
                        {r.status === 'overdue' ? (
                          <>
                            <TrendingDown className="size-3 mr-0.5" />
                            {t('overdue')}
                          </>
                        ) : (
                          <>
                            <TrendingUp className="size-3 mr-0.5" />
                            {t('upcoming')}
                          </>
                        )}
                      </Badge>
                      {r.patternKind && (
                        <Badge variant="outline" className="text-xs font-mono">
                          {r.patternKind}
                        </Badge>
                      )}
                      <span className="text-sm font-mono text-muted-foreground truncate">
                        {r.subject.kind}/{r.subject.externalId}
                      </span>
                    </div>
                    {r.summary && (
                      <p className="text-sm line-clamp-1">{r.summary}</p>
                    )}
                  </div>
                  <div className="text-xs text-right shrink-0 mt-0.5">
                    <div className="font-medium">
                      {formatUtils.formatDate(new Date(r.nextExpectedAt))}
                    </div>
                    <div className="text-muted-foreground">
                      {formatDaysOffset(r.daysFromNow)}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function formatDaysOffset(days: number): string {
  const rounded = Math.round(days);
  if (rounded === 0) return 'today';
  if (rounded > 0) return `in ${rounded}d`;
  return `${-rounded}d ago`;
}

function PredictionsSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <Card key={i}>
          <CardHeader>
            <Skeleton className="h-4 w-32" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function BundleView({ bundle }: { bundle: ContextBundle }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <ProfileCard profile={bundle.profile} />
      <RisksCard risks={bundle.profile?.risks ?? []} />
      <PredictionsCard predictions={bundle.predictions} />
      <PatternsCard
        patternCount={bundle.patterns.length}
        memoryCount={bundle.memories.length}
        observationCount={bundle.observations.length}
        tokensEstimate={bundle.tokensEstimate}
        truncated={bundle.truncated}
        durationMs={bundle.durationMs}
      />
    </div>
  );
}

function ProfileCard({ profile }: { profile: ContextBundle['profile'] }) {
  if (!profile) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <Brain className="size-4" />
            {t('Profile')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {t('No active patterns for this subject yet.')}
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <Brain className="size-4" />
          {t('Profile')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="space-y-2 text-sm">
          {profile.rfmSegment && (
            <DLRow label={t('RFM segment')}>
              <Badge variant="outline" className="capitalize">
                {profile.rfmSegment.replace(/_/g, ' ')}
              </Badge>
              <ScoreTriple
                r={profile.recencyScore}
                f={profile.frequencyScore}
                m={profile.monetaryScore}
              />
            </DLRow>
          )}
          {profile.cadenceSummary && (
            <DLRow label={t('Cadence')}>
              <span>{profile.cadenceSummary}</span>
            </DLRow>
          )}
          {profile.topEntity && (
            <DLRow label={t('Top entity')}>
              <Badge variant="default">{profile.topEntity}</Badge>
            </DLRow>
          )}
          {!profile.rfmSegment && !profile.cadenceSummary && !profile.topEntity && (
            <p className="text-muted-foreground text-xs">
              {t('No segment / cadence / preference signals yet.')}
            </p>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}

function ScoreTriple({
  r,
  f,
  m,
}: {
  r: number | null;
  f: number | null;
  m: number | null;
}) {
  if (r == null && f == null && m == null) return null;
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span>R={r ?? '–'}</span>
      <span>F={f ?? '–'}</span>
      <span>M={m ?? '–'}</span>
    </div>
  );
}

function RisksCard({ risks }: { risks: RiskIndicator[] }) {
  return (
    <Card className={risks.length > 0 ? 'border-amber-300 dark:border-amber-700' : ''}>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <AlertTriangle
            className={`size-4 ${risks.length > 0 ? 'text-amber-500' : ''}`}
          />
          {t('Active risks')}
          {risks.length > 0 && (
            <Badge variant="outline" className="ml-auto">
              {risks.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {risks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('No active risk indicators.')}
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {risks.map((r) => (
              <li
                key={r.sourcePatternId + r.kind}
                className="border rounded-md p-2 bg-amber-50/50 dark:bg-amber-950/20"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium capitalize">
                    {r.kind.replace(/^rfm_/, 'RFM ').replace(/_/g, ' ')}
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {Math.round(r.severity * 100)}%
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{r.description}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function PredictionsCard({ predictions }: { predictions: ContextPrediction[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <Clock className="size-4" />
          {t('Next-expected events')}
          {predictions.length > 0 && (
            <Badge variant="outline" className="ml-auto">
              {predictions.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {predictions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('No active temporal patterns to project from.')}
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {predictions.map((p) => (
              <li key={p.patternId} className="border rounded-md p-2">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <Badge variant="outline" className="text-xs capitalize">
                    {p.patternKind.replace(/_/g, ' ')}
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    {Math.round(p.confidence * 100)}% conf
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2 mb-1">
                  {p.description}
                </p>
                <p className="text-xs">
                  <span className="text-muted-foreground">
                    {t('Expected')}
                  </span>{' '}
                  <span className="font-medium">
                    {formatUtils.formatDate(new Date(p.expectedAt))}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function PatternsCard({
  patternCount,
  memoryCount,
  observationCount,
  tokensEstimate,
  truncated,
  durationMs,
}: {
  patternCount: number;
  memoryCount: number;
  observationCount: number;
  tokensEstimate: number;
  truncated: string[];
  durationMs: number;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <Activity className="size-4" />
          {t('Context bundle')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-3 gap-3 text-center mb-3">
          <Stat label={t('Patterns')} value={patternCount} />
          <Stat label={t('Memories')} value={memoryCount} />
          <Stat label={t('Observations')} value={observationCount} />
        </div>
        <p className="text-xs text-muted-foreground">
          {tokensEstimate.toLocaleString()} {t('tokens')} · {durationMs} ms
          {truncated.length > 0 && (
            <>
              {' '}
              · <span className="text-amber-600">
                {t('truncated')}: {truncated.join(', ')}
              </span>
            </>
          )}
        </p>
      </CardContent>
    </Card>
  );
}

function DLRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground w-24 mt-0.5 shrink-0">
        {label}
      </dt>
      <dd className="flex items-center gap-2 flex-wrap flex-1">{children}</dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-xl font-bold">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
