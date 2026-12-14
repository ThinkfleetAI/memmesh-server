import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ArrowLeft, Brain, Network, Users, Sparkles, TrendingUp } from 'lucide-react';
import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  contextApi,
  type ContextBundle,
} from '@/features/admin-memory/lib/context-api';
import { memorySotaApi } from '@/features/admin-memory/lib/memory-sota-api';

/**
 * Subject detail — drill-down opened from any subject card on the
 * dashboard. Pulls the full context bundle (profile + patterns +
 * predictions + memories + observations) in a single round-trip
 * via the existing /lattice/context endpoint.
 *
 * Future phase: add a "Cohort" section that calls
 * /lattice/cohort + /lattice/cohort/predict to show "people like X
 * also did Y" alongside the subject's own predictions.
 */
export default function SubjectDetailPage() {
  const navigate = useNavigate();
  const params = useParams<{
    projectId: string;
    kind: string;
    externalId: string;
  }>();
  const { projectId, kind, externalId } = params;
  if (!projectId || !kind || !externalId) return null;

  const bundle = useQuery({
    queryKey: ['subject-context', projectId, kind, externalId],
    queryFn: () =>
      contextApi.build(projectId, {
        subject: { kind, externalId },
        maxTokens: 8000,
        memoryLimit: 50,
        predictionLimit: 20,
      }),
  });

  return (
    <div className="container mx-auto py-6 px-4 max-w-6xl">
      <div className="flex items-center gap-3 mb-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate(`/projects/${projectId}/memory`)}
        >
          <ArrowLeft className="size-4" />
          {t('Back')}
        </Button>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {kind}
          </Badge>
          <h1 className="text-xl font-semibold font-mono">{externalId}</h1>
        </div>
      </div>

      {bundle.isLoading && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      )}

      {bundle.error && (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            {t('Could not load subject context.')}
          </CardContent>
        </Card>
      )}

      {bundle.data && (
        <SubjectSections
          bundle={bundle.data}
          projectId={projectId}
          subjectExternalId={externalId}
        />
      )}
    </div>
  );
}

function SubjectSections({
  bundle,
  projectId,
  subjectExternalId,
}: {
  bundle: ContextBundle;
  projectId: string;
  subjectExternalId: string;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <ProfileCard bundle={bundle} />
      <PredictionsCard bundle={bundle} />
      <PatternsCard bundle={bundle} />
      <MemoriesCard bundle={bundle} />
      <RelatedCard bundle={bundle} projectId={projectId} />
      <InsightsCard
        projectId={projectId}
        subjectExternalId={subjectExternalId}
      />
    </div>
  );
}

/**
 * On-demand AI insights (Reflect) about this subject — synthesized higher-order
 * conclusions with provenance back to the source memories. Triggered by a button
 * (not auto-loaded): Reflect runs the LLM, so we only spend on an explicit ask,
 * and `dryRun` previews without persisting.
 */
function InsightsCard({
  projectId,
  subjectExternalId,
}: {
  projectId: string;
  subjectExternalId: string;
}) {
  const [run, setRun] = React.useState(false);
  const insights = useQuery({
    queryKey: ['subject-insights', projectId, subjectExternalId],
    queryFn: () =>
      memorySotaApi.reflect(projectId, {
        userId: subjectExternalId,
        maxInsights: 5,
        dryRun: true,
      }),
    enabled: run,
  });

  const items = insights.data?.insights ?? [];
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Sparkles className="size-4" />
          {t('AI insights')}
          {items.length > 0 && (
            <Badge variant="outline" className="text-xs ml-1">
              {items.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {!run ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              {t('Synthesize higher-order insights about this subject from its memories.')}
            </p>
            <Button size="sm" variant="outline" onClick={() => setRun(true)}>
              <Sparkles className="size-4" />
              {t('Generate insights')}
            </Button>
          </div>
        ) : insights.isLoading ? (
          <Skeleton className="h-24" />
        ) : insights.error ? (
          <div className="text-sm text-muted-foreground">
            {t('Not enough memory to synthesize insights yet.')}
          </div>
        ) : items.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            {t('No insights synthesized.')}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {items.map((ins, i) => (
              <div key={ins.id || i} className="text-sm py-1.5 border-b last:border-0">
                <div>{ins.content}</div>
                <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="accent" className="text-xs">
                    {Math.round(ins.confidence * 100)}% {t('confidence')}
                  </Badge>
                  <span>
                    {ins.sourceIds.length} {t('sources')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Associatively-related memories — surfaces the engine's spreading-activation
 * recall (prefetch_related) in the 360 view: memories linked to this subject's
 * memories through the shared knowledge-graph entities, i.e. context that pure
 * keyword/vector similarity would miss. Cheap (graph read, no LLM).
 */
function RelatedCard({
  bundle,
  projectId,
}: {
  bundle: ContextBundle;
  projectId: string;
}) {
  const seedIds = bundle.memories.slice(0, 10).map((m) => m.id);
  const related = useQuery({
    queryKey: ['subject-related', projectId, seedIds],
    queryFn: () =>
      memorySotaApi.prefetchRelated(projectId, {
        seedMemoryIds: seedIds,
        limit: 15,
      }),
    enabled: seedIds.length > 0,
  });

  const items = related.data ?? [];
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Network className="size-4" />
          {t('Related through the graph')}
          {items.length > 0 && (
            <Badge variant="outline" className="text-xs ml-1">
              {items.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {related.isLoading ? (
          <Skeleton className="h-24" />
        ) : seedIds.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            {t('No memories to relate from yet.')}
          </div>
        ) : items.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            {t('Nothing else is connected to this subject in the graph yet.')}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {items.map((m) => (
              <div
                key={m.id}
                className="text-sm py-1.5 border-b last:border-0"
              >
                {m.content}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ProfileCard({ bundle }: { bundle: ContextBundle }) {
  const p = bundle.profile;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Brain className="size-4" />
          {t('Profile')}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {!p ? (
          <div className="text-sm text-muted-foreground">
            {t('No profile data yet. Mine patterns to populate.')}
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <Row label={t('RFM segment')} value={p.rfmSegment ?? '—'} />
            <Row
              label={t('Recency')}
              value={p.recencyScore !== null ? String(p.recencyScore) : '—'}
            />
            <Row
              label={t('Frequency')}
              value={p.frequencyScore !== null ? String(p.frequencyScore) : '—'}
            />
            <Row
              label={t('Monetary')}
              value={p.monetaryScore !== null ? String(p.monetaryScore) : '—'}
            />
            <Row label={t('Top entity')} value={p.topEntity ?? '—'} />
            <Row label={t('Cadence')} value={p.cadenceSummary ?? '—'} />
            {p.risks.length > 0 && (
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">
                  {t('Risks')}
                </div>
                <div className="flex flex-col gap-1">
                  {p.risks.map((r, i) => (
                    <div
                      key={i}
                      className="text-xs flex items-center gap-2 py-1"
                    >
                      <Badge variant="destructive" className="text-xs">
                        {r.kind}
                      </Badge>
                      <span>{r.description}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PredictionsCard({ bundle }: { bundle: ContextBundle }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Sparkles className="size-4" />
          {t('Predictions')}
          {bundle.predictions.length > 0 && (
            <Badge variant="outline" className="text-xs ml-1">
              {bundle.predictions.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {bundle.predictions.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            {t('No predictions yet. Subject needs more activity history.')}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {bundle.predictions.map((p) => (
              <div
                key={p.patternId}
                className="text-sm flex items-start gap-2 py-1.5 border-b last:border-0"
              >
                <Badge variant="outline" className="text-xs whitespace-nowrap">
                  {(p.confidence * 100).toFixed(0)}%
                </Badge>
                <div className="flex-1 min-w-0">
                  <div className="font-medium">{p.description}</div>
                  <div className="text-xs text-muted-foreground">
                    {p.patternKind} · {new Date(p.expectedAt).toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PatternsCard({ bundle }: { bundle: ContextBundle }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <TrendingUp className="size-4" />
          {t('Behavior patterns')}
          {bundle.patterns.length > 0 && (
            <Badge variant="outline" className="text-xs ml-1">
              {bundle.patterns.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {bundle.patterns.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            {t('No active patterns yet.')}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {bundle.patterns.map((p) => (
              <div
                key={p.id}
                className="text-sm py-1.5 border-b last:border-0"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs">
                    {p.patternKind}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {(p.confidence * 100).toFixed(0)}% conf
                  </span>
                </div>
                <div className="mt-1">{p.summary}</div>
                {p.nextExpectedAt && (
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {t('Next expected: {when}', {
                      when: new Date(p.nextExpectedAt).toLocaleString(),
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MemoriesCard({ bundle }: { bundle: ContextBundle }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Users className="size-4" />
          {t('Recent memories')}
          {bundle.memories.length > 0 && (
            <Badge variant="outline" className="text-xs ml-1">
              {bundle.memories.length}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {bundle.memories.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            {t('No memories for this subject.')}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {bundle.memories.map((m) => (
              <div
                key={m.id}
                className="text-sm py-1.5 border-b last:border-0"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground mb-0.5">
                  <Badge variant="outline" className="text-xs">
                    {m.type}
                  </Badge>
                  <span>imp {m.importance.toFixed(1)}</span>
                  <span>·</span>
                  <span>{new Date(m.created).toLocaleString()}</span>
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
