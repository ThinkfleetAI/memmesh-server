import {
  Brain,
  BrainCard,
  BrainStatus,
  BrainVisibility,
  Permission,
  UpdateBrainRequest,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { brainsHooks } from '../../../../features/brains/lib/brains-hooks';
import { mcpHooks } from '../../../components/project-settings/mcp-server/utils/mcp-hooks';
import { MemoryTable, useMemoryActions } from '../../admin-memory';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LoadingSpinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { KnowledgeGraphTab } from '@/features/admin-memory/components/knowledge-graph-tab';
import { PredictionsTab } from '@/features/admin-memory/components/predictions-tab';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { BrainSourcesPanel } from '@/features/brains/components/brain-sources-panel';
import { PredictionTargetsPanel } from '@/features/brains/components/prediction-targets-panel';
import { PatternsPanel } from '@/features/memory-dashboard/components/patterns-panel';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';

const HostedConnectPanel = ({
  projectId,
  brainId,
}: {
  projectId: string;
  brainId: string;
}) => {
  const { data: mcp } = mcpHooks.useMcpServer(projectId);
  const endpoint = `${window.location.origin}/api/v1/projects/${projectId}/brains/${brainId}/mcp-server/http`;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Hosted connect')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t(
            'Point any MCP client at this endpoint with the project token below to consume the brain (read-only).',
          )}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <div className="text-xs font-medium text-muted-foreground mb-1">
            {t('Endpoint')}
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-muted px-2 py-1 text-xs">
              {endpoint}
            </code>
            <CopyButton textToCopy={endpoint} />
          </div>
        </div>
        <div>
          <div className="text-xs font-medium text-muted-foreground mb-1">
            {t('Bearer token')}
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-muted px-2 py-1 text-xs">
              {mcp?.token ? '••••••••' : t('unavailable')}
            </code>
            {mcp?.token && <CopyButton textToCopy={mcp.token} />}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

/**
 * This brain's content — the memory tagged with its brainId. Managing a brain's
 * knowledge happens here (scoped), so it stays out of the working-memory view.
 */
const BrainContentPanel = ({
  projectId,
  brainId,
}: {
  projectId: string;
  brainId: string;
}) => {
  const { data: items = [], isLoading } = adminMemoryHooks.useList(projectId, {
    brainId,
    limit: 100,
  });
  // Same actions as the Memories console, scoped to this brain — so new memory
  // is tagged to the brain and edits/deletes operate on its content.
  const {
    handleConfirm,
    handleReject,
    handleDelete,
    handleEdit,
    handlePromote,
    handleCreate,
    dialogs,
  } = useMemoryActions(projectId, brainId);
  const { checkAccess } = useAuthorization();
  const canManagePolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              {t('Content')}
              {items.length > 0 && (
                <Badge variant="accent">
                  {items.length}
                  {items.length >= 100 ? '+' : ''}
                </Badge>
              )}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {t(
                "This brain's memory — add, edit, or remove entries here. Kept out of the working-memory view.",
              )}
            </p>
          </div>
          <Button size="sm" onClick={handleCreate}>
            <Plus className="size-4 mr-1" />
            {t('Add Memory')}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <MemoryTable
          memories={items}
          isLoading={isLoading}
          onEdit={handleEdit}
          onConfirm={handleConfirm}
          onReject={handleReject}
          onPromote={handlePromote}
          onDelete={handleDelete}
          canManagePolicy={canManagePolicy}
        />
        {dialogs}
      </CardContent>
    </Card>
  );
};

/**
 * Brain Studio "Tools" tab: activate capability-library tools for this brain.
 * Answer-time tools run on the customer path (memory_answer) before the LLM —
 * deterministic, $0, and they abstain when they don't apply. Ingest tools run
 * engine-side and are shown for transparency (not per-brain toggleable yet).
 */
const BrainToolsPanel = ({
  projectId,
  brainId,
  brain,
  canWrite,
}: {
  projectId: string;
  brainId: string;
  brain: Brain;
  canWrite: boolean;
}) => {
  const { data: catalog = [], isLoading } =
    brainsHooks.useCapabilities(projectId);
  const update = brainsHooks.useUpdate(projectId, brainId);

  const enabledRefs = new Set(
    (brain.card?.tools ?? [])
      .filter((item) => item.enabled !== false)
      .map((item) => item.ref),
  );

  const toggle = (ref: string, on: boolean) => {
    const others = (brain.card?.tools ?? []).filter((item) => item.ref !== ref);
    const tools = on ? [...others, { ref, enabled: true }] : others;
    update.mutate(
      { card: { ...(brain.card ?? {}), tools } },
      { onSuccess: () => toast.success(t('Tools updated')) },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Tools')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t(
            'Activate deterministic tools that answer on the customer path before the LLM — exact, $0, and never hallucinated. Tools abstain when they do not apply.',
          )}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {isLoading && <LoadingSpinner />}
        {catalog.map((cap) => (
          <div
            key={cap.ref}
            className="flex items-start justify-between gap-4 rounded-lg border p-3"
          >
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="font-medium">{cap.name}</span>
                <Badge variant="accent">{cap.kind}</Badge>
                <Badge variant="outline">{cap.costNote}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{cap.description}</p>
            </div>
            <Switch
              checked={enabledRefs.has(cap.ref)}
              disabled={!canWrite || cap.kind === 'ingest' || update.isPending}
              onCheckedChange={(on) => toggle(cap.ref, on)}
            />
          </div>
        ))}
        {!isLoading && catalog.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t('No tools available.')}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

/**
 * Brain Studio "Intelligence" tab: derived capabilities this brain exposes on
 * top of its memory. Predictions and Behaviors are per-brain card flags gating
 * the consumer tools of the same name.
 */
const BrainIntelligencePanel = ({
  projectId,
  brainId,
  brain,
  canWrite,
}: {
  projectId: string;
  brainId: string;
  brain: Brain;
  canWrite: boolean;
}) => {
  const update = brainsHooks.useUpdate(projectId, brainId);
  const rows: {
    key: 'predictEnabled' | 'behaviorsEnabled';
    name: string;
    desc: string;
  }[] = [
    {
      key: 'predictEnabled',
      name: t('Predictions'),
      desc: t(
        'Expose predictive queries (predict) to consumers of this brain.',
      ),
    },
    {
      key: 'behaviorsEnabled',
      name: t('Behaviors'),
      desc: t('Expose emergent-behavior discovery to consumers of this brain.'),
    },
  ];
  const setFlag = (key: 'predictEnabled' | 'behaviorsEnabled', on: boolean) => {
    update.mutate(
      { card: { ...(brain.card ?? {}), [key]: on } },
      { onSuccess: () => toast.success(t('Intelligence updated')) },
    );
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Intelligence')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t('Derived capabilities this brain exposes on top of its memory.')}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {rows.map((r) => (
          <div
            key={r.key}
            className="flex items-start justify-between gap-4 rounded-lg border p-3"
          >
            <div className="flex flex-col gap-1">
              <span className="font-medium">{r.name}</span>
              <p className="text-sm text-muted-foreground">{r.desc}</p>
            </div>
            <Switch
              checked={Boolean(brain.card?.[r.key])}
              disabled={!canWrite || update.isPending}
              onCheckedChange={(on) => setFlag(r.key, on)}
            />
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

/**
 * Brain Studio "Overview" — the brain's spec sheet: eval score + coverage + status
 * at a glance. This is what the marketplace card should mirror (a competency with
 * a spec sheet, not a data dump).
 */
const BrainOverviewPanel = ({ brain }: { brain: Brain }) => {
  const evalScore = brain.card?.evaluation?.score;
  const cov = brain.card?.coverage;
  const fmt = (n?: number) => (n == null ? '—' : n.toLocaleString());
  const stat = (label: string, value: string) => (
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <span className="text-xl font-semibold">{value}</span>
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{t('Overview')}</CardTitle>
          {brain.card?.evaluation?.benchmark && (
            <Badge variant="outline">{brain.card.evaluation.benchmark}</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {stat(
          t('Eval score'),
          evalScore == null
            ? '—'
            : `${Math.round(evalScore <= 1 ? evalScore * 100 : evalScore)}%`,
        )}
        {stat(t('Facts'), fmt(cov?.facts))}
        {stat(t('Subjects'), fmt(cov?.subjects))}
        {stat(t('Procedures'), fmt(cov?.reasoning?.total))}
      </CardContent>
    </Card>
  );
};

export const BrainDetailPage = () => {
  const projectId = authenticationSession.getProjectId() ?? '';
  const { brainId = '' } = useParams<{ brainId: string }>();
  const navigate = useNavigate();
  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(Permission.WRITE_BRAIN);

  const { data: brain, isLoading } = brainsHooks.useBrain(projectId, brainId);
  const update = brainsHooks.useUpdate(projectId, brainId);
  const remove = brainsHooks.useDelete(projectId);

  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [version, setVersion] = useState('');
  const [visibility, setVisibility] = useState<BrainVisibility>(
    BrainVisibility.PRIVATE,
  );
  const [status, setStatus] = useState<BrainStatus>(BrainStatus.DRAFT);
  const [rightsAttested, setRightsAttested] = useState(false);
  const [cardJson, setCardJson] = useState('{}');

  useEffect(() => {
    if (!brain) return;
    setName(brain.name);
    setDomain(brain.domain ?? '');
    setVersion(brain.version);
    setVisibility(brain.visibility);
    setStatus(brain.status);
    setRightsAttested(brain.rightsAttested);
    setCardJson(JSON.stringify(brain.card ?? {}, null, 2));
  }, [brain]);

  if (isLoading || !brain) {
    return (
      <div className="flex items-center justify-center p-8">
        <LoadingSpinner />
      </div>
    );
  }

  const save = () => {
    let card: BrainCard | undefined;
    try {
      card = cardJson.trim() ? (JSON.parse(cardJson) as BrainCard) : undefined;
    } catch {
      toast.error(t('Brain Card is not valid JSON'));
      return;
    }
    const request: UpdateBrainRequest = {
      name,
      domain: domain || undefined,
      version,
      visibility,
      status,
      rightsAttested,
      card,
    };
    update.mutate(request, {
      onSuccess: () => toast.success(t('Brain saved')),
    });
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-4xl">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() =>
            navigate(authenticationSession.appendProjectRoutePrefix('/brains'))
          }
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold">{brain.name}</h1>
          <p className="font-mono text-xs text-muted-foreground">
            {brain.externalId}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Badge variant="outline">{brain.brainInterface}</Badge>
          <Badge
            variant={status === BrainStatus.PUBLISHED ? 'success' : 'outline'}
          >
            {status}
          </Badge>
        </div>
      </div>

      {/*
       * Brain Studio — tabs follow the natural build flow (spec-sheet first,
       * then knowledge, then intelligence, then config/publish). See
       * docs/specs/brain-studio-ia.md. Tools/Rules/Retrieval/Base Model/Eval
       * are progressively added; Tools + Intelligence config live under Settings
       * until they earn their own tabs.
       */}
      <Tabs defaultValue="overview" className="w-full">
        <TabsList>
          <TabsTrigger value="overview">{t('Overview')}</TabsTrigger>
          <TabsTrigger value="memories">{t('Knowledge')}</TabsTrigger>
          <TabsTrigger value="graph">{t('Knowledge Graph')}</TabsTrigger>
          <TabsTrigger value="data">{t('Data')}</TabsTrigger>
          {(brain.card?.predictEnabled || brain.card?.behaviorsEnabled) && (
            <TabsTrigger value="intelligence">{t('Intelligence')}</TabsTrigger>
          )}
          <TabsTrigger value="settings">{t('Settings')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4 flex flex-col gap-6">
          <BrainOverviewPanel brain={brain} />
        </TabsContent>

        {/*
         * Data sits OUTSIDE the predictEnabled gate on purpose. Connecting a
         * source is what makes a brain predictable in the first place, so
         * hiding it until predictions are enabled is the wrong order — you
         * would be asking someone to turn on a capability that has nothing to
         * work from.
         */}
        <TabsContent value="data" className="mt-4 flex flex-col gap-6">
          <BrainSourcesPanel
            projectId={projectId}
            brainId={brainId}
            canWrite={canWrite}
          />
        </TabsContent>

        <TabsContent value="settings" className="mt-4 flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('Details')}</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">{t('Name')}</label>
                <Input
                  value={name}
                  disabled={!canWrite}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">{t('Domain')}</label>
                <Input
                  value={domain}
                  disabled={!canWrite}
                  onChange={(e) => setDomain(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">{t('Version')}</label>
                <Input
                  value={version}
                  disabled={!canWrite}
                  onChange={(e) => setVersion(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">{t('Visibility')}</label>
                <Select
                  value={visibility}
                  disabled={!canWrite}
                  onValueChange={(v) => setVisibility(v as BrainVisibility)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={BrainVisibility.PRIVATE}>
                      {t('Private')}
                    </SelectItem>
                    <SelectItem value={BrainVisibility.UNLISTED}>
                      {t('Unlisted')}
                    </SelectItem>
                    <SelectItem value={BrainVisibility.PUBLIC}>
                      {t('Public')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium">{t('Status')}</label>
                <Select
                  value={status}
                  disabled={!canWrite}
                  onValueChange={(v) => setStatus(v as BrainStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={BrainStatus.DRAFT}>
                      {t('Draft')}
                    </SelectItem>
                    <SelectItem value={BrainStatus.PUBLISHED}>
                      {t('Published')}
                    </SelectItem>
                    <SelectItem value={BrainStatus.ARCHIVED}>
                      {t('Archived')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2 pt-6">
                <Switch
                  checked={rightsAttested}
                  disabled={!canWrite}
                  onCheckedChange={setRightsAttested}
                />
                <label className="text-sm">{t('Rights attested')}</label>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('Brain Card')}</CardTitle>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Manifest surfaced in the catalog — provenance, coverage, evaluation, pricing.',
                )}
              </p>
            </CardHeader>
            <CardContent>
              <Textarea
                className="font-mono text-xs min-h-[220px]"
                value={cardJson}
                disabled={!canWrite}
                onChange={(e) => setCardJson(e.target.value)}
              />
            </CardContent>
          </Card>

          <BrainToolsPanel
            projectId={projectId}
            brainId={brainId}
            brain={brain}
            canWrite={canWrite}
          />

          <BrainIntelligencePanel
            projectId={projectId}
            brainId={brainId}
            brain={brain}
            canWrite={canWrite}
          />

          <HostedConnectPanel projectId={projectId} brainId={brainId} />

          {canWrite && (
            <div className="flex items-center justify-between">
              <Button
                variant="destructive"
                className="gap-2"
                onClick={() => {
                  remove.mutate(brainId, {
                    onSuccess: () => {
                      toast.success(t('Brain deleted'));
                      navigate(
                        authenticationSession.appendProjectRoutePrefix(
                          '/brains',
                        ),
                      );
                    },
                  });
                }}
              >
                <Trash2 className="h-4 w-4" />
                {t('Delete')}
              </Button>
              <Button loading={update.isPending} onClick={save}>
                {t('Save changes')}
              </Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="memories" className="mt-4 flex flex-col gap-6">
          <BrainContentPanel projectId={projectId} brainId={brainId} />
        </TabsContent>

        {/*
         * The brain's knowledge graph. Still PROJECT-scoped: KG entity `brainId`
         * is only "first-creating brain" (entities dedup across brains), so a
         * naive per-brain filter would drop shared entities and leave dangling
         * edges. Strict per-brain KG isolation is deferred to the engine
         * entity-dedup work (see docs/specs/brain-tenancy-execution-plan.md
         * Phase 3). Reuses the admin KnowledgeGraphTab until then.
         */}
        <TabsContent value="graph" className="mt-4 flex flex-col gap-2">
          <div>
            <h2 className="text-lg font-semibold">{t('Knowledge Graph')}</h2>
            <p className="text-sm text-muted-foreground">
              {t(
                "The typed entities and relationships extracted from this workspace's memory. Shown workspace-wide for now; strict per-brain KG isolation is pending the engine entity-dedup change.",
              )}
            </p>
          </div>
          <KnowledgeGraphTab projectId={projectId} />
        </TabsContent>

        {/* Intelligence output — shown only for brains that expose the capability.
         * Data is currently project-scoped; per-brain isolation of predictions/
         * behaviors is pending the engine change (memory-item brain_id). */}
        {(brain.card?.predictEnabled || brain.card?.behaviorsEnabled) && (
          <TabsContent
            value="intelligence"
            className="mt-4 flex flex-col gap-6"
          >
            {brain.card?.predictEnabled && (
              <section className="flex flex-col gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{t('Predictions')}</h2>
                  <p className="text-sm text-muted-foreground">
                    {t(
                      'Predictive queries over this brain. Data is project-scoped for now; per-brain isolation is in progress.',
                    )}
                  </p>
                </div>
                {/* Questions come BEFORE the ad-hoc query panel: a registered
                    target is the durable form, and it is what calibration is
                    scored against over time. The panel below it stays for
                    one-off exploration. */}
                <PredictionTargetsPanel
                  projectId={projectId}
                  brainId={brainId}
                  canWrite={canWrite}
                />
                <PredictionsTab projectId={projectId} />
              </section>
            )}

            {brain.card?.behaviorsEnabled && (
              <section className="flex flex-col gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{t('Behaviors')}</h2>
                  <p className="text-sm text-muted-foreground">
                    {t(
                      "Emergent behavior patterns for this brain's subjects, scoped to this brain.",
                    )}
                  </p>
                </div>
                <PatternsPanel projectId={projectId} brainId={brainId} />
              </section>
            )}
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
};

export default BrainDetailPage;
