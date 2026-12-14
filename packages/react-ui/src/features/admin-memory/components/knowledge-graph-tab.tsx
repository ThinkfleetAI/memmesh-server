/**
 * Knowledge Graph admin panel.
 *
 * Layout: status banner + stat cards on top, then a Flow ↔ List ↔ Graph view
 * toggle, then the chosen view alongside the entity detail panel.
 *
 * The detail panel is where the graph stops being read-only: it hosts the
 * RelationshipEditor, which can create, re-target, re-label and retire the
 * selected entity's relationships. Editing honours the bi-temporal contract —
 * "retire" sets `validTo` rather than deleting, and an edit is retire +
 * re-assert, never an in-place update. See relationship-editor.tsx and
 * docs/specs/kg-relationship-editing.md for why.
 *
 * The panel loads edges with `includeLiterals`, so it shows relationships
 * whose object is a value rather than an entity. The canvas does not — a
 * literal has no node to draw to — which is why the stat cards report the
 * traversable count and the literal count separately.
 */

import {
  MemoryEntity,
  MemoryEntityType,
  MemoryScope,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  AlertCircle,
  Box,
  Brain,
  Building2,
  CheckCircle2,
  FileText,
  History,
  Layers,
  List,
  Loader2,
  MapPin,
  Network,
  Package,
  Power,
  PowerOff,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  User,
  Workflow,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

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
import { Skeleton } from '@/components/ui/skeleton';
import { GraphCanvas } from '@/features/admin-memory/components/graph-canvas';
import { RelationshipEditor } from '@/features/admin-memory/components/relationship-editor';
import { RelationshipSankey } from '@/features/admin-memory/components/relationship-sankey';
import { memoryGraphHooks } from '@/features/admin-memory/lib/memory-graph-hooks';

function entityIcon(type: MemoryEntityType) {
  switch (type) {
    case MemoryEntityType.PERSON:
      return <User className="size-3.5" />;
    case MemoryEntityType.ORG:
      return <Building2 className="size-3.5" />;
    case MemoryEntityType.PROJECT:
      return <Layers className="size-3.5" />;
    case MemoryEntityType.PRODUCT:
      return <Package className="size-3.5" />;
    case MemoryEntityType.LOCATION:
      return <MapPin className="size-3.5" />;
    case MemoryEntityType.DOCUMENT:
      return <FileText className="size-3.5" />;
    case MemoryEntityType.CONCEPT:
      return <Sparkles className="size-3.5" />;
    default:
      return <Box className="size-3.5" />;
  }
}

export function KnowledgeGraphTab({ projectId }: { projectId: string }) {
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [view, setView] = useState<'flow' | 'list' | 'graph'>('flow');
  // Set when the operator drags one node onto another on the canvas: the
  // gesture means "these two are related", so we open the create dialog with
  // the object already chosen rather than making them retype it.
  const [pendingLink, setPendingLink] = useState<{
    subjectId: string;
    objectId: string;
  } | null>(null);

  const listParams = useMemo(
    () => ({
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(typeFilter !== 'all' ? { type: typeFilter as MemoryEntityType } : {}),
      limit: 100,
    }),
    [search, typeFilter],
  );

  const { data: entities = [], isLoading } = memoryGraphHooks.useListEntities(
    projectId,
    listParams,
  );

  return (
    <div className="space-y-4">
      <ExtractionHeader projectId={projectId} />
      <StatsCards projectId={projectId} />

      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-md border bg-background p-0.5">
          <Button
            variant={view === 'flow' ? 'default' : 'ghost'}
            size="sm"
            className="h-7 px-3"
            onClick={() => setView('flow')}
          >
            <Workflow className="size-3.5 mr-1.5" />
            {t('Flow view')}
          </Button>
          <Button
            variant={view === 'list' ? 'default' : 'ghost'}
            size="sm"
            className="h-7 px-3"
            onClick={() => setView('list')}
          >
            <List className="size-3.5 mr-1.5" />
            {t('List view')}
          </Button>
          <Button
            variant={view === 'graph' ? 'default' : 'ghost'}
            size="sm"
            className="h-7 px-3"
            onClick={() => setView('graph')}
          >
            <Network className="size-3.5 mr-1.5" />
            {t('Graph view')}
          </Button>
        </div>
        <div className="text-xs text-muted-foreground">
          {entities.length > 0 && `${entities.length} entities`}
        </div>
      </div>

      {view === 'flow' && (
        <div className="space-y-4">
          <RelationshipSankey
            projectId={projectId}
            selectedEntityId={selectedEntityId}
            onSelect={setSelectedEntityId}
          />
          {selectedEntityId && (
            <EntityDetail
              projectId={projectId}
              entityId={selectedEntityId}
              onClose={() => setSelectedEntityId(null)}
            />
          )}
        </div>
      )}

      {view === 'graph' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_460px] gap-4">
          <GraphCanvas
            projectId={projectId}
            entities={entities}
            selectedEntityId={selectedEntityId}
            onSelect={setSelectedEntityId}
            onConnect={(subjectId, objectId) => {
              setSelectedEntityId(subjectId);
              setPendingLink({ subjectId, objectId });
            }}
          />
          <EntityDetail
            projectId={projectId}
            entityId={selectedEntityId}
            onClose={() => setSelectedEntityId(null)}
            pendingObjectId={
              pendingLink?.subjectId === selectedEntityId
                ? pendingLink.objectId
                : null
            }
            onPendingConsumed={() => setPendingLink(null)}
          />
        </div>
      )}

      {view === 'list' && (
        <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-4">
          {/* ─── Left: entity list ─── */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Brain className="size-4" />
                {t('Entities')}
                {entities.length > 0 && (
                  <Badge variant="outline" className="ml-auto">
                    {entities.length}
                  </Badge>
                )}
              </CardTitle>
              <div className="flex gap-2 mt-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                  <Input
                    className="pl-8 h-8 text-sm"
                    placeholder={t('Search by name or alias...')}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="w-[120px] h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('All types')}</SelectItem>
                    {Object.values(MemoryEntityType).map((tp) => (
                      <SelectItem key={tp} value={tp}>
                        <span className="capitalize">{tp}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[600px] overflow-y-auto">
                {isLoading ? (
                  <div className="p-3 space-y-2">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Skeleton key={i} className="h-8 w-full" />
                    ))}
                  </div>
                ) : entities.length === 0 ? (
                  <div className="px-4 py-10 text-center text-sm text-muted-foreground">
                    <Network className="size-8 mx-auto mb-2 opacity-50" />
                    {t('No entities yet')}
                  </div>
                ) : (
                  <ul className="divide-y">
                    {entities.map((e) => (
                      <li key={e.id}>
                        <button
                          className={`w-full text-left px-3 py-2 hover:bg-accent transition flex items-center gap-2 ${
                            selectedEntityId === e.id ? 'bg-accent' : ''
                          }`}
                          onClick={() => setSelectedEntityId(e.id)}
                        >
                          {entityIcon(e.type)}
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">
                              {e.canonicalName}
                              {e.validTo && (
                                <span className="ml-2 text-xs text-orange-500">
                                  {t('(retired)')}
                                </span>
                              )}
                            </div>
                            {e.aliases && e.aliases.length > 0 && (
                              <div className="text-xs text-muted-foreground truncate">
                                {e.aliases.slice(0, 3).join(', ')}
                                {e.aliases.length > 3 && '…'}
                              </div>
                            )}
                          </div>
                          <Badge variant="outline" className="text-xs capitalize shrink-0">
                            {e.type}
                          </Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>

          {/* ─── Right: entity detail ─── */}
          <EntityDetail
            projectId={projectId}
            entityId={selectedEntityId}
            onClose={() => setSelectedEntityId(null)}
          />
        </div>
      )}
    </div>
  );
}

function ExtractionHeader({ projectId }: { projectId: string }) {
  const { data: stats } = memoryGraphHooks.useStats(projectId);
  const toggle = memoryGraphHooks.useToggleExtraction(projectId);
  const backfill = memoryGraphHooks.useBackfill(projectId);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  if (!stats) return null;
  const platform = stats.extraction.platformEnabled;
  const project = stats.extraction.projectEnabled;
  const effective = platform && project;

  const handleToggle = async () => {
    try {
      const res = await toggle.mutateAsync(!project);
      toast.success(
        res.extractionEnabledForProject
          ? t('Extraction enabled for this project')
          : t('Extraction disabled for this project'),
      );
    } catch {
      toast.error(t('Failed to update extraction setting'));
    }
  };

  // Run backfill in batches of 50 until remaining hits 0 or an error stops it.
  // Sequential so cost stays predictable and the operator can watch the
  // progress in the stats cards above (auto-refresh every ~15s).
  const handleBackfill = async () => {
    if (running) return;
    setRunning(true);
    setRemaining(null);
    let totalProcessed = 0;
    let totalEntities = 0;
    let totalEdges = 0;
    let totalIn = 0;
    let totalOut = 0;
    try {
      // Preview first — zero-cost — to confirm count.
      const preview = await backfill.mutateAsync({ dryRun: true });
      if (preview.found === 0) {
        toast.info(t('No memories left to backfill — graph is up to date.'));
        return;
      }
      const cost = ((preview.found * 210) / 100_000).toFixed(2); // 210 micro-cents per typical memory
      const confirmed = window.confirm(
        `Backfill ${preview.found} memories? Approximate cost $${cost}.`,
      );
      if (!confirmed) return;

      // Loop batches.
      // Safety cap: at most 100 batches per click (5000 memories) so a runaway
      // doesn't spin forever; the operator can click again to continue.
      for (let i = 0; i < 100; i++) {
        const res = await backfill.mutateAsync({ limit: 50, dryRun: false });
        totalProcessed += res.processed;
        totalEntities += res.entitiesCreated;
        totalEdges += res.edgesCreated;
        totalIn += res.inputTokens;
        totalOut += res.outputTokens;
        setRemaining(res.remaining);
        if (res.remaining === 0 || res.processed === 0) break;
      }
      const finalCost = (
        ((totalIn / 1_000_000) * 100 + (totalOut / 1_000_000) * 500) /
        100
      ).toFixed(4);
      toast.success(
        `Backfill complete: ${totalProcessed} memories, ${totalEntities} entities, ${totalEdges} edges. $${finalCost}.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'unknown error';
      toast.error(`Backfill failed: ${msg}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card>
      <CardContent className="py-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2">
            {effective ? (
              <CheckCircle2 className="size-4 mt-0.5 text-green-500" />
            ) : (
              <AlertCircle className="size-4 mt-0.5 text-orange-500" />
            )}
            <div>
              <p className="font-medium text-sm flex items-center gap-2">
                {t('Memory Knowledge Graph')}
                {effective ? (
                  <Badge variant="default" className="text-xs">
                    {t('Extraction live')}
                  </Badge>
                ) : !platform ? (
                  <Badge variant="outline" className="text-xs">
                    {t('Platform disabled')}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-xs">
                    {t('Project opted out')}
                  </Badge>
                )}
              </p>
              <p className="text-muted-foreground text-xs mt-0.5">
                {!platform
                  ? t(
                      'Extraction is off platform-wide. Set AP_MEMORY_ENTITY_EXTRACTION_ENABLED=true to enable.',
                    )
                  : effective
                    ? t('New memories are extracted into the graph automatically.')
                    : t('This project has opted out. Re-enable below.')}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {effective && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleBackfill}
                disabled={running}
                title={t('Run extraction on existing memories that have no graph rows yet')}
              >
                {running ? (
                  <>
                    <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                    {remaining !== null
                      ? `Backfilling… ${remaining} left`
                      : t('Backfilling…')}
                  </>
                ) : (
                  <>
                    <RefreshCw className="size-3.5 mr-1.5" />
                    {t('Backfill from history')}
                  </>
                )}
              </Button>
            )}
            {platform && (
              <Button
                size="sm"
                variant={project ? 'outline' : 'default'}
                onClick={handleToggle}
                disabled={toggle.isPending}
              >
                {project ? (
                  <>
                    <PowerOff className="size-3.5 mr-1.5" />
                    {t('Disable for this project')}
                  </>
                ) : (
                  <>
                    <Power className="size-3.5 mr-1.5" />
                    {t('Enable for this project')}
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function StatsCards({ projectId }: { projectId: string }) {
  const { data: stats, isLoading } = memoryGraphHooks.useStats(projectId);

  if (isLoading || !stats) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    );
  }

  // The drawable graph is only the entity-to-entity part, so `edgeCount` on
  // its own is actively misleading — an operator looking at the canvas is
  // looking at `entityObjectEdges` while the card says something much larger.
  // Measured on QA: 86.1% of edges point at a literal. Showing the split is
  // the difference between "the graph is small" and "most of it isn't drawn".
  const drawable = stats.entityObjectEdges;
  const literal = stats.literalObjectEdges;
  const literalShare =
    drawable + literal > 0
      ? Math.round((literal / (drawable + literal)) * 100)
      : 0;

  const cards = [
    {
      label: t('Entities'),
      value: stats.entityCount,
      sub: stats.retiredEntities > 0
        ? `${stats.retiredEntities} retired`
        : null,
      icon: <Brain className="size-4 text-muted-foreground" />,
    },
    {
      label: t('Traversable edges'),
      value: drawable,
      sub: t('{literal} more point at a value ({share}%)', {
        literal,
        share: literalShare,
      }),
      icon: <Network className="size-4 text-muted-foreground" />,
    },
    {
      label: t('Hand-curated'),
      value: stats.manualEdges,
      sub: t('asserted by a person'),
      icon: <ShieldCheck className="size-4 text-muted-foreground" />,
    },
    {
      label: t('Memories with edges'),
      value: stats.memoriesWithEdges,
      sub: null,
      icon: <Sparkles className="size-4 text-muted-foreground" />,
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {cards.map((c) => (
        <Card key={c.label}>
          <CardContent className="py-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">{c.label}</span>
              {c.icon}
            </div>
            <div className="text-2xl font-bold">{c.value}</div>
            {c.sub && (
              <div className="text-xs text-muted-foreground mt-0.5">{c.sub}</div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function EntityDetail({
  projectId,
  entityId,
  onClose,
  pendingObjectId,
  onPendingConsumed,
}: {
  projectId: string;
  entityId: string | null;
  onClose: () => void;
  /** Object entity id pre-selected by a canvas drag-connect. */
  pendingObjectId?: string | null;
  onPendingConsumed?: () => void;
}) {
  // includeLiterals: an editor over `objectId IS NOT NULL` would show a
  // fraction of the real graph (86.1% of QA edges have a literal object) and
  // silently omit most of what anyone asserted. The canvas still draws only
  // entity-to-entity edges — a literal has no node — but the editor lists
  // everything and groups the extraction bookkeeping separately.
  const { data, isLoading } = memoryGraphHooks.useEntity(projectId, entityId, {
    includeLiterals: true,
  });
  const retireEntity = memoryGraphHooks.useRetireEntity(projectId);
  const { data: pendingObject = null } = memoryGraphHooks.useEntity(
    projectId,
    pendingObjectId ?? null,
  );

  const entity: MemoryEntity | null = data?.entity ?? null;
  const edges = data?.edges ?? [];

  if (!entityId) {
    return (
      <Card>
        <CardContent className="py-16 text-center text-sm text-muted-foreground">
          <Network className="size-10 mx-auto mb-3 opacity-50" />
          {t('Select an entity to see its outgoing relationships')}
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-6 space-y-3">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-32 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!entity) {
    return (
      <Card>
        <CardContent className="py-16 text-center text-sm text-muted-foreground">
          {t('Entity not found')}
        </CardContent>
      </Card>
    );
  }

  const handleRetireEntity = async () => {
    try {
      await retireEntity.mutateAsync({ entityId: entity.id });
      toast.success(t('Entity retired (history preserved)'));
    } catch {
      toast.error(t('Failed to retire entity'));
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg flex items-center gap-2 flex-wrap">
              {entityIcon(entity.type)}
              {entity.canonicalName}
              <Badge variant="outline" className="capitalize">{entity.type}</Badge>
              <Badge variant="outline" className="capitalize text-xs">
                {entity.scope as MemoryScope}
              </Badge>
              {entity.validTo && (
                <Badge variant="destructive" className="text-xs">
                  {t('Retired')}
                </Badge>
              )}
            </CardTitle>
            {entity.description && (
              <p className="text-sm text-muted-foreground mt-1">
                {entity.description}
              </p>
            )}
            {entity.aliases && entity.aliases.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {entity.aliases.map((a) => (
                  <Badge key={a} variant="outline" className="text-xs">
                    {a}
                  </Badge>
                ))}
              </div>
            )}
            <div className="text-xs text-muted-foreground mt-2 space-x-3">
              <span>
                {t('Valid from')} {new Date(entity.validFrom).toLocaleString()}
              </span>
              {entity.validTo && (
                <span className="text-orange-500">
                  {t('Retired')} {new Date(entity.validTo).toLocaleString()}
                </span>
              )}
            </div>
          </div>
          <div className="flex gap-1">
            {!entity.validTo && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleRetireEntity}
                disabled={retireEntity.isPending}
              >
                <History className="size-4 mr-1" />
                {t('Retire')}
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
              <X className="size-4" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <RelationshipEditor
          projectId={projectId}
          subject={entity}
          edges={edges}
          presetObject={pendingObject?.entity ?? null}
          onPresetConsumed={onPendingConsumed}
        />
      </CardContent>
    </Card>
  );
}
