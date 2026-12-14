/**
 * Relationship editor for the Knowledge Graph canvas.
 *
 * Until now the graph was write-only-by-robot: the extraction pipeline wrote
 * edges and a human could look at them. This makes the selected entity's
 * outgoing relationships genuinely editable — create, re-target, re-label,
 * retire — with the bi-temporal semantics intact and the history visible.
 *
 * Two decisions shape everything here.
 *
 * 1. THERE IS NO EDGE UPDATE. Editing is retire-then-assert: the old edge keeps
 *    its row and its validity window, a new edge carries the corrected claim,
 *    and the chain between them is walkable. A destructive PATCH would make
 *    "what did the graph believe in March" — the reason this store is
 *    bi-temporal at all — unanswerable. The dialog says so, because an
 *    operator clicking Save should know a second row is about to exist.
 *
 * 2. LITERAL-OBJECT EDGES ARE SHOWN. `objectId IS NOT NULL` filters hide
 *    86.1% of the QA graph (520,433 of 604,442 edges), so an editor built on
 *    the drawable subset would silently omit most of what anyone asserted.
 *    They are not all equal, though — see ANNOTATION_PREDICATES.
 */

import {
  GraphTraversalEdge,
  MemoryEdgeAssertionSource,
  MemoryEdgeRetirementKind,
  MemoryEntity,
  MemoryEntityType,
  edgeAssertionSource,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  AlertTriangle,
  Ban,
  History,
  Link2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Type as TypeIcon,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { memoryGraphHooks } from '@/features/admin-memory/lib/memory-graph-hooks';

/**
 * Predicates whose "literal object" is extraction bookkeeping rather than a
 * relationship anybody would curate.
 *
 * Measured on the QA corpus: `about` alone is 36.3% of all literal-object
 * edges and its object is a whole sentence (a memory summary, not a value),
 * and the four annotation predicates below are emitted as a fixed per-memory
 * tuple totalling a further ~29.2%. Together that is two-thirds of the literal
 * population. Showing them inline would bury the ~20% that are genuine
 * relations whose object simply failed to resolve to an entity — which is
 * exactly the population a human should be fixing. So they are collapsed by
 * default rather than hidden: they are real rows, and an operator auditing
 * extraction quality needs to reach them.
 */
const ANNOTATION_PREDICATES = new Set([
  'about',
  'topic_domain',
  'speech_act',
  'time_orientation',
  'sentiment',
]);

const SOURCE_META: Record<
  MemoryEdgeAssertionSource,
  {
    label: string;
    hint: string;
    icon: JSX.Element;
    variant: 'success' | 'accent' | 'outline';
  }
> = {
  [MemoryEdgeAssertionSource.MANUAL]: {
    label: 'Human',
    hint: 'Asserted by a person in this console — the highest-trust edge in the graph.',
    icon: <ShieldCheck className="size-3" />,
    variant: 'success',
  },
  [MemoryEdgeAssertionSource.STRUCTURAL]: {
    label: 'Structural',
    hint: 'Built deterministically from structured fields. No model in the loop.',
    icon: <Wrench className="size-3" />,
    variant: 'accent',
  },
  [MemoryEdgeAssertionSource.EXTRACTION]: {
    label: 'Extracted',
    hint: "Inferred by the extraction pipeline from a memory's text. Unlabelled legacy edges also read as this.",
    icon: <Sparkles className="size-3" />,
    variant: 'outline',
  },
  [MemoryEdgeAssertionSource.IMPORT]: {
    label: 'Imported',
    hint: 'Loaded in bulk or synced from another store.',
    icon: <Link2 className="size-3" />,
    variant: 'outline',
  },
};

function ProvenanceBadge({ metadata }: { metadata: unknown }) {
  const meta = SOURCE_META[edgeAssertionSource(metadata)];
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant={meta.variant} className="gap-1 text-xs font-normal">
          {meta.icon}
          {t(meta.label)}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-[260px]">{t(meta.hint)}</TooltipContent>
    </Tooltip>
  );
}

function ObjectCell({ edge }: { edge: GraphTraversalEdge }) {
  if (edge.object) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Link2 className="size-3 shrink-0 text-muted-foreground" />
        <span className="font-medium">{edge.object.canonicalName}</span>
        <Badge variant="outline" className="text-xs capitalize">
          {edge.object.type}
        </Badge>
      </span>
    );
  }
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <TypeIcon className="size-3 shrink-0 text-muted-foreground" />
      <span className="truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
        {edge.objectLiteral}
      </span>
    </span>
  );
}

// ─── Entity picker ──────────────────────────────────────────────────

/**
 * Search-and-pick over live entities, with an escape hatch to mint one.
 *
 * The mint path is what turns "likes → 'rainbow design' (literal)" into a real
 * traversable edge, which is the single most valuable edit available here:
 * ~20% of the literal population is relational predicates whose object never
 * resolved, and no amount of re-extraction fixes them if the entity does not
 * exist yet.
 */
function EntityPicker({
  projectId,
  value,
  seedName,
  onChange,
}: {
  projectId: string;
  value: MemoryEntity | null;
  seedName?: string;
  onChange: (entity: MemoryEntity | null) => void;
}) {
  const [search, setSearch] = useState(seedName ?? '');
  const [newType, setNewType] = useState<MemoryEntityType>(
    MemoryEntityType.CONCEPT,
  );
  const { data: entities = [], isLoading } = memoryGraphHooks.useListEntities(
    projectId,
    { search: search.trim() || undefined, limit: 25 },
  );
  const createEntity = memoryGraphHooks.useCreateEntity(projectId);

  const exactMatch = entities.some(
    (e) => e.canonicalName.toLowerCase() === search.trim().toLowerCase(),
  );

  const handleCreate = async () => {
    const name = search.trim();
    if (!name) return;
    try {
      const created = await createEntity.mutateAsync({
        type: newType,
        canonicalName: name,
      });
      onChange(created);
      toast.success(t('Created entity "{name}"', { name }));
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Failed to create entity'),
      );
    }
  };

  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
        <Link2 className="size-3.5 text-muted-foreground" />
        <span className="flex-1 truncate text-sm font-medium">
          {value.canonicalName}
        </span>
        <Badge variant="outline" className="text-xs capitalize">
          {value.type}
        </Badge>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-xs"
          onClick={() => onChange(null)}
        >
          {t('Change')}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
        <Input
          className="h-8 pl-8 text-sm"
          placeholder={t('Search entities…')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="max-h-44 overflow-y-auto rounded-md border">
        {isLoading ? (
          <p className="px-3 py-4 text-center text-xs text-muted-foreground">
            {t('Searching…')}
          </p>
        ) : entities.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-muted-foreground">
            {t('No matching entities')}
          </p>
        ) : (
          <ul className="divide-y">
            {entities.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-sm transition hover:bg-accent"
                  onClick={() => onChange(e)}
                >
                  <span className="flex-1 truncate">{e.canonicalName}</span>
                  <Badge variant="outline" className="text-xs capitalize">
                    {e.type}
                  </Badge>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {search.trim().length > 0 && !exactMatch && (
        <div className="flex items-center gap-2">
          <Select
            value={newType}
            onValueChange={(v) => setNewType(v as MemoryEntityType)}
          >
            <SelectTrigger className="h-8 w-[130px] text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.values(MemoryEntityType).map((tp) => (
                <SelectItem key={tp} value={tp}>
                  <span className="capitalize">{tp}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 flex-1 text-xs"
            disabled={createEntity.isPending}
            onClick={handleCreate}
          >
            <Plus className="mr-1 size-3" />
            {t('Create "{name}"', { name: search.trim() })}
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── Create / revise dialog ─────────────────────────────────────────

type EdgeDraft = {
  predicate: string;
  objectMode: 'entity' | 'literal';
  objectEntity: MemoryEntity | null;
  objectLiteral: string;
  weight: number;
  kind: MemoryEdgeRetirementKind;
  at: string;
  reason: string;
};

/** `datetime-local` wants `YYYY-MM-DDTHH:mm` in LOCAL time, not an ISO Z. */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function EdgeDialog({
  projectId,
  subject,
  edge,
  open,
  onOpenChange,
  presetObject,
}: {
  projectId: string;
  subject: MemoryEntity;
  /** null = create a new relationship; otherwise revise this one. */
  edge: GraphTraversalEdge | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-selected object, e.g. from dragging one node onto another. */
  presetObject?: MemoryEntity | null;
}) {
  const isRevision = edge !== null;
  const { data: predicates = [] } = memoryGraphHooks.usePredicates(projectId);
  const createEdge = memoryGraphHooks.useCreateEdge(projectId);
  const reviseEdge = memoryGraphHooks.useReviseEdge(projectId);

  const initial = useMemo<EdgeDraft>(
    () => ({
      predicate: edge?.predicate ?? '',
      objectMode: edge ? (edge.object ? 'entity' : 'literal') : 'entity',
      objectEntity: edge?.object ?? presetObject ?? null,
      objectLiteral: edge?.objectLiteral ?? '',
      weight: edge?.weight ?? 1,
      kind: MemoryEdgeRetirementKind.CHANGE,
      at: toLocalInput(new Date()),
      reason: '',
    }),
    [edge, presetObject],
  );
  const [draft, setDraft] = useState<EdgeDraft>(initial);
  // Re-seed whenever the dialog is opened against a different edge.
  const [seededFor, setSeededFor] = useState<string | null>(edge?.id ?? null);
  if (open && seededFor !== (edge?.id ?? null)) {
    setSeededFor(edge?.id ?? null);
    setDraft(initial);
  }

  const set = <K extends keyof EdgeDraft>(key: K, value: EdgeDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const objectResolved =
    draft.objectMode === 'entity'
      ? draft.objectEntity !== null
      : draft.objectLiteral.trim().length > 0;
  const canSubmit = draft.predicate.trim().length > 0 && objectResolved;
  const isCorrection = draft.kind === MemoryEdgeRetirementKind.CORRECTION;
  // A literal being promoted to an entity is the edit worth calling out — it
  // is what makes an untraversable edge traversable.
  const promotingLiteral =
    isRevision && edge?.object === null && draft.objectMode === 'entity';

  const handleSubmit = async () => {
    const objectFields =
      draft.objectMode === 'entity'
        ? { objectId: draft.objectEntity!.id }
        : { objectLiteral: draft.objectLiteral.trim() };
    try {
      if (isRevision) {
        await reviseEdge.mutateAsync({
          edgeId: edge!.id,
          predicate: draft.predicate.trim(),
          ...objectFields,
          weight: draft.weight,
          kind: draft.kind,
          ...(isCorrection ? {} : { at: new Date(draft.at).toISOString() }),
          reason: draft.reason.trim() || undefined,
        });
        toast.success(
          isCorrection
            ? t(
                'Corrected. The previous assertion is voided and kept for audit.',
              )
            : t('Updated. The previous assertion is retained as history.'),
        );
      } else {
        await createEdge.mutateAsync({
          subjectId: subject.id,
          predicate: draft.predicate.trim(),
          ...objectFields,
          weight: draft.weight,
          validFrom: new Date(draft.at).toISOString(),
          reason: draft.reason.trim() || undefined,
        });
        toast.success(t('Relationship added'));
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Failed to save relationship'),
      );
    }
  };

  const pending = createEdge.isPending || reviseEdge.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isRevision ? t('Edit relationship') : t('Add relationship')}
          </DialogTitle>
          <DialogDescription>
            {isRevision
              ? t(
                  'Saving does not overwrite the existing edge. It retires that assertion and records a new one, so the graph can still be asked what it believed before this change.',
                )
              : t(
                  'A relationship you assert here is marked as human-authored — the highest-trust tier in the graph.',
                )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-2.5 py-2 text-sm">
            <span className="font-medium">{subject.canonicalName}</span>
            <Badge variant="outline" className="text-xs capitalize">
              {subject.type}
            </Badge>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="kg-predicate">{t('Relationship')}</Label>
            <Input
              id="kg-predicate"
              list="kg-predicate-options"
              className="h-8 font-mono text-sm"
              placeholder="works_at"
              value={draft.predicate}
              onChange={(e) => set('predicate', e.target.value)}
            />
            {/* Offer the vocabulary already in the graph so nobody coins
                `works_for` next to 900 existing `works_at` edges. */}
            <datalist id="kg-predicate-options">
              {predicates.map((p) => (
                <option key={p.predicate} value={p.predicate}>
                  {`${p.edges} edges`}
                </option>
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>{t('Points at')}</Label>
              <div className="inline-flex rounded-md border p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={draft.objectMode === 'entity' ? 'default' : 'ghost'}
                  className="h-6 px-2 text-xs"
                  onClick={() => set('objectMode', 'entity')}
                >
                  <Link2 className="mr-1 size-3" />
                  {t('An entity')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={draft.objectMode === 'literal' ? 'default' : 'ghost'}
                  className="h-6 px-2 text-xs"
                  onClick={() => set('objectMode', 'literal')}
                >
                  <TypeIcon className="mr-1 size-3" />
                  {t('A value')}
                </Button>
              </div>
            </div>
            {draft.objectMode === 'entity' ? (
              <EntityPicker
                projectId={projectId}
                value={draft.objectEntity}
                seedName={edge?.objectLiteral ?? undefined}
                onChange={(e) => set('objectEntity', e)}
              />
            ) : (
              <Input
                className="h-8 font-mono text-sm"
                placeholder={t('e.g. 2019-04-01, $40,000, v1.2.3')}
                value={draft.objectLiteral}
                onChange={(e) => set('objectLiteral', e.target.value)}
              />
            )}
            {promotingLiteral && (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Sparkles className="mt-0.5 size-3 shrink-0" />
                {t(
                  'Linking this to an entity makes the relationship traversable — literal objects are dead ends that graph walks cannot follow through.',
                )}
              </p>
            )}
          </div>

          {isRevision && (
            <div className="space-y-1.5">
              <Label>{t('Why is this changing?')}</Label>
              <Select
                value={draft.kind}
                onValueChange={(v) =>
                  set('kind', v as MemoryEdgeRetirementKind)
                }
              >
                <SelectTrigger className="h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={MemoryEdgeRetirementKind.CHANGE}>
                    {t('The fact changed — it used to be true')}
                  </SelectItem>
                  <SelectItem value={MemoryEdgeRetirementKind.CORRECTION}>
                    {t('It was wrong — it was never true')}
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {isCorrection
                  ? t(
                      'The old assertion is voided across all of time: no historical query will return it. The row is kept for audit.',
                    )
                  : t(
                      'The old assertion stays true up to the date below, and historical queries before that date still return it.',
                    )}
              </p>
            </div>
          )}

          {!isCorrection && (
            <div className="space-y-1.5">
              <Label htmlFor="kg-at">
                {isRevision ? t('Effective from') : t('True since')}
              </Label>
              <Input
                id="kg-at"
                type="datetime-local"
                className="h-8 text-sm"
                value={draft.at}
                onChange={(e) => set('at', e.target.value)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="kg-weight">
              {t('Confidence')} — {Math.round(draft.weight * 100)}%
            </Label>
            <Input
              id="kg-weight"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={draft.weight}
              onChange={(e) => set('weight', Number(e.target.value))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="kg-reason">{t('Note (optional)')}</Label>
            <Textarea
              id="kg-reason"
              className="min-h-[60px] text-sm"
              placeholder={t(
                'Recorded with the assertion, for whoever reads this later.',
              )}
              value={draft.reason}
              onChange={(e) => set('reason', e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t('Cancel')}
          </Button>
          <Button
            type="button"
            disabled={!canSubmit || pending}
            onClick={handleSubmit}
          >
            {isRevision ? t('Retire and replace') : t('Add relationship')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── History ────────────────────────────────────────────────────────

function EdgeHistoryDialog({
  projectId,
  edgeId,
  onClose,
}: {
  projectId: string;
  edgeId: string | null;
  onClose: () => void;
}) {
  const { data: chain = [], isLoading } = memoryGraphHooks.useEdgeHistory(
    projectId,
    edgeId,
  );

  return (
    <Dialog open={edgeId !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('Relationship history')}</DialogTitle>
          <DialogDescription>
            {t(
              'Every assertion in this chain, oldest first — what was claimed, over which period, and on whose authority.',
            )}
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('Loading…')}
          </p>
        ) : chain.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('No history found for this edge.')}
          </p>
        ) : (
          <ol className="max-h-[420px] space-y-2 overflow-y-auto">
            {chain.map((rev) => {
              const voided = rev.expiredAt !== null;
              return (
                <li
                  key={rev.id}
                  className={`rounded-md border p-3 text-sm ${
                    rev.isCurrent ? 'border-primary/50 bg-primary/5' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="font-mono text-xs">
                      {rev.predicate}
                    </Badge>
                    <span className="font-medium">
                      {rev.objectName ?? rev.objectLiteral}
                    </span>
                    {rev.provenance && (
                      <ProvenanceBadge
                        metadata={{ provenance: rev.provenance }}
                      />
                    )}
                    {rev.isCurrent && (
                      <Badge variant="success" className="text-xs">
                        {t('Current')}
                      </Badge>
                    )}
                    {voided && (
                      <Badge variant="destructive" className="gap-1 text-xs">
                        <Ban className="size-3" />
                        {t('Never true')}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-1.5 text-xs text-muted-foreground">
                    {voided
                      ? t(
                          'Voided on {at} — this claim is returned by no historical query.',
                          {
                            at: new Date(rev.expiredAt!).toLocaleString(),
                          },
                        )
                      : t('True from {from} {to}', {
                          from: new Date(rev.validFrom).toLocaleString(),
                          to: rev.validTo
                            ? t('until {until}', {
                                until: new Date(rev.validTo).toLocaleString(),
                              })
                            : t('onwards'),
                        })}
                  </div>
                  {rev.retirement?.reason && (
                    <p className="mt-1.5 rounded bg-muted px-2 py-1 text-xs italic">
                      “{rev.retirement.reason}”
                    </p>
                  )}
                  {!rev.retirement?.reason && rev.provenance?.reason && (
                    <p className="mt-1.5 rounded bg-muted px-2 py-1 text-xs italic">
                      “{rev.provenance.reason}”
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── The editor ─────────────────────────────────────────────────────

export function RelationshipEditor({
  projectId,
  subject,
  edges,
  presetObject,
  onPresetConsumed,
}: {
  projectId: string;
  subject: MemoryEntity;
  /** The subject's outgoing edges, INCLUDING literal-object ones. */
  edges: GraphTraversalEdge[];
  /** Set when the canvas drag-connected two nodes; opens the create dialog. */
  presetObject?: MemoryEntity | null;
  onPresetConsumed?: () => void;
}) {
  const [dialogEdge, setDialogEdge] = useState<GraphTraversalEdge | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [historyEdgeId, setHistoryEdgeId] = useState<string | null>(null);
  const [showAnnotations, setShowAnnotations] = useState(false);
  const retireEdge = memoryGraphHooks.useRetireEdge(projectId);

  // Open the create dialog as soon as the canvas hands us a drag target.
  if (presetObject && !dialogOpen) {
    setDialogEdge(null);
    setDialogOpen(true);
  }

  const { relational, annotations } = useMemo(() => {
    const relational: GraphTraversalEdge[] = [];
    const annotations: GraphTraversalEdge[] = [];
    for (const e of edges) {
      (ANNOTATION_PREDICATES.has(e.predicate) ? annotations : relational).push(
        e,
      );
    }
    return { relational, annotations };
  }, [edges]);

  const untraversable = relational.filter((e) => e.object === null).length;

  const handleRetire = async (edge: GraphTraversalEdge) => {
    // Which axis moves is a real decision, not a confirmation formality: a
    // CHANGE keeps the claim true up to now, a CORRECTION says it never was.
    // Defaulting silently would put the wrong thing in the audit trail.
    const wasWrong = window.confirm(
      t(
        'Retire "{predicate}"?\n\nOK — it was never true (correct the record; no historical query will return it).\nCancel — it stopped being true just now (history before now is preserved).',
        { predicate: edge.predicate },
      ),
    );
    try {
      await retireEdge.mutateAsync({
        edgeId: edge.id,
        kind: wasWrong
          ? MemoryEdgeRetirementKind.CORRECTION
          : MemoryEdgeRetirementKind.CHANGE,
      });
      toast.success(
        wasWrong
          ? t('Voided. The row is kept for audit.')
          : t('Retired. History before now is preserved.'),
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Failed to retire relationship'),
      );
    }
  };

  const renderRows = (rows: GraphTraversalEdge[]) =>
    rows.map((edge) => (
      <TableRow key={edge.id}>
        <TableCell>
          <Badge variant="outline" className="font-mono text-xs">
            {edge.predicate}
          </Badge>
        </TableCell>
        <TableCell className="max-w-[280px] text-sm">
          <ObjectCell edge={edge} />
        </TableCell>
        <TableCell>
          <ProvenanceBadge metadata={edge.metadata} />
        </TableCell>
        <TableCell className="text-center text-xs">
          {Math.round(edge.weight * 100)}%
        </TableCell>
        <TableCell className="text-xs text-muted-foreground">
          {new Date(edge.validFrom).toLocaleDateString()}
          {edge.validTo && (
            <div className="text-orange-500">
              {t('Retired')} {new Date(edge.validTo).toLocaleDateString()}
            </div>
          )}
        </TableCell>
        <TableCell className="text-right">
          <div className="flex justify-end gap-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  onClick={() => setHistoryEdgeId(edge.id)}
                >
                  <History className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('History')}</TooltipContent>
            </Tooltip>
            {!edge.validTo && (
              <>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      onClick={() => {
                        setDialogEdge(edge);
                        setDialogOpen(true);
                      }}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('Edit')}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={retireEdge.isPending}
                      onClick={() => handleRetire(edge)}
                    >
                      <Ban className="size-3.5 text-orange-500" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('Retire')}</TooltipContent>
                </Tooltip>
              </>
            )}
          </div>
        </TableCell>
      </TableRow>
    ));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">
          {t('Outgoing relationships')}
        </span>
        <Badge variant="outline">{relational.length}</Badge>
        {untraversable > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="accent" className="gap-1 text-xs font-normal">
                <AlertTriangle className="size-3" />
                {t('{count} not traversable', { count: untraversable })}
              </Badge>
            </TooltipTrigger>
            <TooltipContent className="max-w-[280px]">
              {t(
                'These point at a literal value rather than an entity, so graph walks stop at them. Edit one and link it to an entity to make it traversable.',
              )}
            </TooltipContent>
          </Tooltip>
        )}
        <Button
          size="sm"
          variant="outline"
          className="ml-auto h-7"
          onClick={() => {
            setDialogEdge(null);
            setDialogOpen(true);
          }}
        >
          <Plus className="mr-1 size-3.5" />
          {t('Add')}
        </Button>
      </div>

      {relational.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t('No relationships yet. Add one, or let extraction populate them.')}
        </p>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[150px]">{t('Predicate')}</TableHead>
                <TableHead>{t('Object')}</TableHead>
                <TableHead className="w-[110px]">{t('Source')}</TableHead>
                <TableHead className="w-[70px] text-center">
                  {t('Conf.')}
                </TableHead>
                <TableHead className="w-[130px]">{t('Valid')}</TableHead>
                <TableHead className="w-[110px]" />
              </TableRow>
            </TableHeader>
            <TableBody>{renderRows(relational)}</TableBody>
          </Table>
        </div>
      )}

      {annotations.length > 0 && (
        <div className="space-y-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={() => setShowAnnotations((s) => !s)}
          >
            {showAnnotations ? '▾' : '▸'}{' '}
            {t('{count} extraction annotations', {
              count: annotations.length,
            })}
          </Button>
          {showAnnotations && (
            <>
              <p className="text-xs text-muted-foreground">
                {t(
                  'Per-memory bookkeeping the extractor emits (topic, sentiment, summary). Editable, but they describe the extraction rather than the world.',
                )}
              </p>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[150px]">
                        {t('Predicate')}
                      </TableHead>
                      <TableHead>{t('Object')}</TableHead>
                      <TableHead className="w-[110px]">{t('Source')}</TableHead>
                      <TableHead className="w-[70px] text-center">
                        {t('Conf.')}
                      </TableHead>
                      <TableHead className="w-[130px]">{t('Valid')}</TableHead>
                      <TableHead className="w-[110px]" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>{renderRows(annotations)}</TableBody>
                </Table>
              </div>
            </>
          )}
        </div>
      )}

      <EdgeDialog
        projectId={projectId}
        subject={subject}
        edge={dialogEdge}
        open={dialogOpen}
        presetObject={presetObject}
        onOpenChange={(o) => {
          setDialogOpen(o);
          if (!o) {
            setDialogEdge(null);
            onPresetConsumed?.();
          }
        }}
      />
      <EdgeHistoryDialog
        projectId={projectId}
        edgeId={historyEdgeId}
        onClose={() => setHistoryEdgeId(null)}
      />
    </div>
  );
}
