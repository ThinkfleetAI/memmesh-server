/**
 * Relationship Graph — "Flow" (Sankey) view.
 *
 * Renders the knowledge graph as a three-column flow: source entities →
 * relationship types → object entities/literals, with ribbon width proportional
 * to edge count. This is the overview representation — it answers "what kinds of
 * relationships dominate and which entities are most connected" at a glance,
 * where the force-directed graph is for neighbourhood exploration.
 *
 * Clicking a source/object node selects that entity (surfaced in the detail
 * panel below the graph by the parent). Predicate and "+N more"/"Other" bucket
 * nodes are not selectable.
 */
import { t } from 'i18next';
import { Loader2, Network, Workflow } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

import { memoryGraphHooks } from '../lib/memory-graph-hooks';
import {
  buildSankeyModel,
  layoutSankey,
  type LaidOutNode,
} from '../lib/sankey-model';

const HEIGHT = 520;
/** Per-row target height used to grow the canvas as buckets are expanded. */
const ROW_HEIGHT = 30;
/** Visible viewport cap; the canvas scrolls internally past this. */
const VIEWPORT_MAX = 600;

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export function RelationshipSankey({
  projectId,
  selectedEntityId,
  onSelect,
}: {
  projectId: string;
  selectedEntityId: string | null;
  onSelect: (entityId: string) => void;
}) {
  const { data: edges = [], isLoading } = memoryGraphHooks.useListEdges(projectId);
  const { data: stats } = memoryGraphHooks.useStats(projectId);

  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // How many nodes each column reveals; clicking a "+N more"/"Other" bucket
  // pages its column open. Starts at the model defaults.
  const [limits, setLimits] = useState({ sources: 10, targets: 12, predicates: 6 });
  const expand = (column: 'source' | 'predicate' | 'target') =>
    setLimits((prev) => ({
      sources: prev.sources + (column === 'source' ? 10 : 0),
      targets: prev.targets + (column === 'target' ? 10 : 0),
      predicates: prev.predicates + (column === 'predicate' ? 6 : 0),
    }));

  const model = useMemo(
    () =>
      buildSankeyModel(edges, {
        maxSources: limits.sources,
        maxTargets: limits.targets,
        maxPredicates: limits.predicates,
      }),
    [edges, limits],
  );

  // Grow the canvas with the tallest column so revealed rows stay readable; the
  // container caps the viewport and scrolls past it.
  const maxRows = useMemo(() => {
    const counts = { source: 0, predicate: 0, target: 0 };
    for (const n of model.nodes) counts[n.column] += 1;
    return Math.max(counts.source, counts.predicate, counts.target, 1);
  }, [model.nodes]);
  const svgHeight = Math.max(HEIGHT, maxRows * ROW_HEIGHT + 24);

  const layout = useMemo(
    () => layoutSankey(model, { width, height: svgHeight }),
    [model, width, svgHeight],
  );

  const [hoverLink, setHoverLink] = useState<number | null>(null);

  // Node ids are column-scoped ("s:"/"t:"); resolve them back to entity ids so a
  // selected entity emphasises its ribbons whether it appears as a subject, an
  // object, or both.
  const nodeEntityId = useMemo(
    () => new Map(layout.nodes.map((n) => [n.id, n.entityId])),
    [layout.nodes],
  );
  const linkActive = (i: number): boolean => {
    if (hoverLink === i) return true;
    if (!selectedEntityId) return false;
    const l = layout.links[i];
    return (
      nodeEntityId.get(l.sourceId) === selectedEntityId ||
      nodeEntityId.get(l.targetId) === selectedEntityId
    );
  };
  const anyEmphasis = hoverLink !== null || selectedEntityId !== null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Workflow className="size-4" />
            {t('Relationship Graph')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div
            ref={containerRef}
            className="w-full overflow-y-auto overflow-x-hidden"
            style={{ maxHeight: VIEWPORT_MAX }}
          >
            {isLoading ? (
              <div className="flex items-center justify-center" style={{ height: HEIGHT }}>
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </div>
            ) : layout.links.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center text-sm text-muted-foreground gap-2"
                style={{ height: HEIGHT }}
              >
                <Network className="size-8 opacity-50" />
                {t('No relationships yet')}
              </div>
            ) : (
              <svg
                width={width}
                height={svgHeight}
                viewBox={`0 0 ${width} ${svgHeight}`}
                className="overflow-visible"
              >
                {/* ── Ribbons ── */}
                <g>
                  {layout.links.map((l, i) => {
                    const active = linkActive(i);
                    return (
                      <path
                        key={`${l.sourceId}->${l.targetId}-${i}`}
                        d={l.path}
                        fill={l.color}
                        fillOpacity={active ? 0.72 : anyEmphasis ? 0.12 : 0.34}
                        className="transition-[fill-opacity] duration-150"
                        onMouseEnter={() => setHoverLink(i)}
                        onMouseLeave={() => setHoverLink(null)}
                      >
                        <title>
                          {`${nodeLabelFor(layout.nodes, l.sourceId)} · ${l.predicate} · ${nodeLabelFor(layout.nodes, l.targetId)} — ${l.value}`}
                        </title>
                      </path>
                    );
                  })}
                </g>

                {/* ── Nodes + labels ── */}
                <g>
                  {layout.nodes.map((n) => (
                    <SankeyNodeGlyph
                      key={n.id}
                      node={n}
                      selected={!!selectedEntityId && n.entityId === selectedEntityId}
                      onSelect={onSelect}
                      onExpand={expand}
                    />
                  ))}
                </g>
              </svg>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Right rail: stats + legend ── */}
      <div className="flex flex-col gap-3">
        <StatCard value={stats?.entityCount ?? model.totals.sources} label={t('Entities')} />
        <StatCard value={model.totals.predicates} label={t('Relationship types')} />
        <StatCard value={stats?.edgeCount ?? model.totals.edges} label={t('Edges')} />

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{t('Top relationship types')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 pb-4">
            {model.predicateStats.slice(0, 6).map((p) => (
              <div key={p.predicate} className="flex items-center gap-2 text-sm">
                <span
                  className="size-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: p.color }}
                />
                <span className="truncate flex-1" title={p.predicate}>
                  {p.predicate}
                </span>
                <span className="text-muted-foreground tabular-nums">{p.pct}%</span>
              </div>
            ))}
            {model.predicateStats.length === 0 && (
              <span className="text-sm text-muted-foreground">{t('None yet')}</span>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function nodeLabelFor(nodes: LaidOutNode[], id: string): string {
  return nodes.find((n) => n.id === id)?.label ?? id;
}

function SankeyNodeGlyph({
  node,
  selected,
  onSelect,
  onExpand,
}: {
  node: LaidOutNode;
  selected: boolean;
  onSelect: (entityId: string) => void;
  onExpand: (column: 'source' | 'predicate' | 'target') => void;
}) {
  const selectable = !!node.entityId && !node.isBucket;
  const expandable = !!node.isBucket;
  const clickable = selectable || expandable;
  const handleClick = selectable
    ? () => onSelect(node.entityId!)
    : expandable
      ? () => onExpand(node.column)
      : undefined;
  const barFill =
    node.column === 'predicate'
      ? node.color ?? 'hsl(var(--muted-foreground))'
      : node.isBucket
        ? 'hsl(var(--muted-foreground))'
        : 'hsl(var(--foreground))';

  // Label placement: sources to the left of the bar, predicates + targets to
  // the right. Predicate labels sit centred vertically on their (usually tall)
  // bar; entity labels are clamped so long names don't collide.
  const isSource = node.column === 'source';
  const labelX = isSource ? node.x - 6 : node.x + node.w + 6;
  const labelAnchor = isSource ? 'end' : 'start';
  const maxChars = node.column === 'predicate' ? 22 : 16;

  const labelClass = expandable
    ? 'fill-primary text-[11px] font-medium underline'
    : node.isBucket
      ? 'fill-muted-foreground text-[11px]'
      : node.column === 'predicate'
        ? 'fill-foreground text-[11px] font-medium'
        : 'fill-foreground text-[11px]';

  return (
    <g
      className={clickable ? 'cursor-pointer' : undefined}
      onClick={handleClick}
    >
      <rect
        x={node.x}
        y={node.y}
        width={node.w}
        height={node.h}
        rx={2}
        fill={barFill}
        fillOpacity={node.isBucket ? 0.5 : 0.9}
        stroke={selected ? 'hsl(var(--primary))' : 'transparent'}
        strokeWidth={selected ? 2 : 0}
      />
      <text
        x={labelX}
        y={node.y + node.h / 2}
        dominantBaseline="middle"
        textAnchor={labelAnchor}
        className={labelClass}
        style={clickable ? undefined : { pointerEvents: 'none' }}
      >
        {truncate(node.label, maxChars)}
        <title>
          {expandable ? `${node.label} — click to reveal` : node.label}
        </title>
      </text>
    </g>
  );
}

function StatCard({ value, label }: { value: number; label: string }) {
  return (
    <Card>
      <CardContent className="py-3">
        <div className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  );
}
