/**
 * Neural memory-graph canvas for the admin Knowledge Graph tab.
 *
 * Renders the real, typed knowledge graph (currently-loaded entities + their
 * edges) as a dark, glowing, force-directed graph — entities are glowing gem
 * nodes colored by `MemoryEntityType`, connected by thin curved edges labeled
 * with the relationship `predicate`. The data is 100% real: nodes are the
 * `entities` prop, edges are whatever `useListEdges` returns; nothing is faked.
 *
 * Layout: a deterministic seed (hash of the entity id placed on a circle — no
 * Math.random, which is blocked in some envs) is relaxed with a small inline
 * force simulation (all-pairs repulsion + edge springs + mild centering) over
 * a few hundred iterations on mount / when the data changes. After that React
 * Flow owns the nodes so they stay draggable.
 *
 * Performance budget: comfortable up to a few hundred entities. Past that we'd
 * switch to a server-side sampled sub-graph (already available via
 * `/graph/traverse`).
 */

import { MemoryEntity, MemoryEntityType } from '@activepieces/shared';
import {
  BaseEdge,
  Background,
  BackgroundVariant,
  Controls,
  Edge,
  EdgeLabelRenderer,
  EdgeProps,
  Handle,
  Node,
  NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { t } from 'i18next';
import { Sparkles } from 'lucide-react';
import { useEffect, useMemo } from 'react';

import { memoryGraphHooks } from '@/features/admin-memory/lib/memory-graph-hooks';

// ─── Per-type palette ───────────────────────────────────────────────
//
// Vivid hues on a near-black canvas, mapped from the real enum values. Each
// node glows in its type color; edges blend their endpoints' hues.

const TYPE_COLORS: Record<MemoryEntityType, string> = {
  [MemoryEntityType.PERSON]:   '#5B8DEF', // blue
  [MemoryEntityType.LOCATION]: '#3FC6E0', // cyan
  [MemoryEntityType.ORG]:      '#A78BFA', // violet
  [MemoryEntityType.PRODUCT]:  '#E26FE8', // magenta
  [MemoryEntityType.CONCEPT]:  '#C77DFF', // purple/pink
  [MemoryEntityType.EVENT]:    '#7CE08A', // green
  [MemoryEntityType.PROJECT]:  '#5BD6A0', // teal-green
  [MemoryEntityType.DOCUMENT]: '#94A3B8', // slate
  [MemoryEntityType.OTHER]:    '#A1A1AA', // zinc
};

function typeColor(type: MemoryEntityType): string {
  return TYPE_COLORS[type] ?? TYPE_COLORS[MemoryEntityType.OTHER];
}

// ─── Custom node: glowing gem ───────────────────────────────────────

type EntityNodeData = {
  entity: MemoryEntity;
  selected: boolean;
  /** node radius in px, derived from degree (more edges → bigger) */
  size: number;
};

function EntityNode({ data, isConnectable }: NodeProps<Node<EntityNodeData>>) {
  const e = data.entity;
  const color = typeColor(e.type);
  const retired = !!e.validTo;
  const size = data.size;
  const selected = data.selected;

  // Glow intensity scales up when selected; retired nodes are dimmed.
  const baseGlow = retired ? 0.25 : selected ? 0.95 : 0.6;
  const ringWidth = selected ? 2.5 : 1.5;

  return (
    <div
      title={`${e.type.toUpperCase()} · ${e.canonicalName}${retired ? ` (${t('retired')})` : ''}`}
      aria-label={`${e.type} ${e.canonicalName}`}
      style={{ position: 'relative', width: size, height: size, opacity: retired ? 0.45 : 1 }}
    >
      {/* Handles are invisible until the canvas is editable, so the read-only
          view keeps its clean gem silhouette. When connectable they get a real
          hit area — a 0×0 handle cannot be grabbed. */}
      <Handle
        type="target"
        position={Position.Left}
        className={
          isConnectable
            ? '!w-2 !h-2 !border !border-white/60 !bg-white/25'
            : '!opacity-0 !w-0 !h-0 !border-0 !min-w-0 !min-h-0'
        }
        isConnectable={isConnectable}
      />
      {/* The gem itself: a hexagon with a bright core + outer color glow. */}
      <div
        style={{
          width: '100%',
          height: '100%',
          clipPath:
            'polygon(50% 0%, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%)',
          background: `radial-gradient(circle at 50% 35%, #ffffff 0%, ${color} 38%, ${color} 70%, ${shade(color, -0.4)} 100%)`,
          boxShadow: `0 0 ${size * 0.5}px ${size * 0.18}px ${rgba(color, baseGlow)}, 0 0 ${size * 0.18}px ${rgba('#ffffff', selected ? 0.55 : 0.2)} inset`,
          border: `${ringWidth}px solid ${rgba(color, selected ? 1 : 0.7)}`,
          transition: 'box-shadow 120ms ease, transform 120ms ease',
          transform: selected ? 'scale(1.12)' : 'scale(1)',
        }}
      />
      {/* Label: dim uppercase mono type + bright canonical name. Absolutely
          positioned below the gem so it doesn't inflate the node's measured
          box — React Flow centers the node on its position via nodeOrigin. */}
      <div
        className="pointer-events-none select-none"
        style={{
          position: 'absolute',
          top: '100%',
          left: '50%',
          transform: 'translateX(-50%)',
          marginTop: 5,
          textAlign: 'center',
          width: 'max-content',
          maxWidth: 150,
        }}
      >
        <div
          style={{
            fontFamily:
              'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 8,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: rgba(color, retired ? 0.5 : 0.85),
            lineHeight: 1.1,
          }}
        >
          {e.type}
        </div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: retired ? '#94a3b8' : '#E6EDF8',
            textShadow: '0 1px 3px rgba(0,0,0,0.9)',
            lineHeight: 1.15,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
          }}
        >
          {e.canonicalName}
        </div>
        {retired && (
          <div style={{ fontSize: 8, color: '#fb923c', letterSpacing: '0.1em' }}>
            {t('retired')}
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className={
          isConnectable
            ? '!w-2 !h-2 !border !border-white/60 !bg-white/25'
            : '!opacity-0 !w-0 !h-0 !border-0 !min-w-0 !min-h-0'
        }
        isConnectable={isConnectable}
      />
    </div>
  );
}

// ─── Custom edge: thin glowing bezier with a midpoint predicate label ──

type RelEdgeData = {
  color: string;
  label: string;
  highlighted: boolean;
  retired: boolean;
};

function RelationshipEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<Edge<RelEdgeData>>) {
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    curvature: 0.3,
  });

  const color = data?.color ?? '#7C9CF0';
  const highlighted = data?.highlighted ?? false;
  const retired = data?.retired ?? false;
  const stroke = retired ? '#fb923c' : color;
  const opacity = retired ? 0.4 : highlighted ? 0.95 : 0.45;
  const width = highlighted ? 2 : 1.1;

  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke,
          strokeWidth: width,
          opacity,
          strokeDasharray: retired ? '4 4' : undefined,
          filter: `drop-shadow(0 0 ${highlighted ? 4 : 2}px ${rgba(stroke, highlighted ? 0.8 : 0.45)})`,
        }}
      />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan pointer-events-none select-none"
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 8.5,
              letterSpacing: '0.04em',
              color: highlighted ? rgba(color, 1) : 'rgba(176, 190, 217, 0.7)',
              background: 'rgba(7, 11, 22, 0.72)',
              padding: '1px 5px',
              borderRadius: 5,
              border: `1px solid ${rgba(stroke, highlighted ? 0.6 : 0.22)}`,
              whiteSpace: 'nowrap',
              opacity: retired ? 0.55 : 1,
            }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const NODE_TYPES = { entity: EntityNode };
const EDGE_TYPES = { relationship: RelationshipEdge };

// ─── Color helpers (no deps) ────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(
    h.length === 3
      ? h.split('').map((c) => c + c).join('')
      : h,
    16,
  );
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Lighten (amount > 0) or darken (amount < 0) a hex color. */
function shade(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (c: number) =>
    Math.max(0, Math.min(255, Math.round(c + (amount < 0 ? c : 255 - c) * amount)));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

/** Average two hex colors into an `rgb()` string (for edge tint). */
function blend(a: string, b: string): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return `#${[(r1 + r2) >> 1, (g1 + g2) >> 1, (b1 + b2) >> 1]
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;
}

// ─── Force-directed layout (inline, deterministic) ──────────────────
//
// Seed each node on a circle from a stable hash of its id (no Math.random —
// blocked in some sandboxes), then relax with a few hundred iterations of:
//   • repulsion between all node pairs (Coulomb-like, 1/d²),
//   • spring attraction along edges (Hooke-like),
//   • mild pull toward the center.
// The result is an organic, recognizable layout that's identical across loads.

type Vec = { x: number; y: number };

function hash01(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // map to [0, 1)
  return ((h >>> 0) % 100000) / 100000;
}

function forceLayout(
  entities: MemoryEntity[],
  links: Array<{ source: string; target: string }>,
): Map<string, Vec> {
  const n = entities.length;
  const pos = new Map<string, Vec>();
  const idx = new Map<string, number>();

  // Deterministic seed: spread on a circle, radius/angle from id hash so the
  // sim doesn't start fully degenerate (all on one ring).
  const seedR = 60 + n * 8;
  entities.forEach((e, i) => {
    idx.set(e.id, i);
    const a = hash01(e.id) * Math.PI * 2;
    const r = seedR * (0.4 + 0.6 * hash01(e.id + '#r'));
    pos.set(e.id, { x: Math.cos(a) * r, y: Math.sin(a) * r });
  });

  if (n <= 1) return pos;

  // Build adjacency for spring forces (dedup; ignore self-loops / unknown ids).
  const edges = links
    .filter((l) => idx.has(l.source) && idx.has(l.target) && l.source !== l.target)
    .map((l) => [l.source, l.target] as const);

  const area = (seedR * 2) ** 2;
  const k = Math.sqrt(area / n);     // ideal spacing (Fruchterman–Reingold)
  const REPULSION = k * k;
  const SPRING = 0.06;
  const CENTER = 0.012;
  const iterations = Math.min(400, 180 + n * 2);

  let temp = k * 0.8;                // simulated-annealing cooling
  const cool = temp / (iterations + 1);

  for (let it = 0; it < iterations; it++) {
    const disp = entities.map(() => ({ x: 0, y: 0 }));

    // Repulsion (all pairs).
    for (let i = 0; i < n; i++) {
      const pi = pos.get(entities[i].id)!;
      for (let j = i + 1; j < n; j++) {
        const pj = pos.get(entities[j].id)!;
        let dx = pi.x - pj.x;
        let dy = pi.y - pj.y;
        let dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const force = REPULSION / (dist * dist);
        dx /= dist;
        dy /= dist;
        disp[i].x += dx * force;
        disp[i].y += dy * force;
        disp[j].x -= dx * force;
        disp[j].y -= dy * force;
      }
    }

    // Spring attraction along edges.
    for (const [s, tgt] of edges) {
      const i = idx.get(s)!;
      const j = idx.get(tgt)!;
      const pi = pos.get(s)!;
      const pj = pos.get(tgt)!;
      const dx = pi.x - pj.x;
      const dy = pi.y - pj.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const force = SPRING * (dist - k);
      const ux = (dx / dist) * force;
      const uy = (dy / dist) * force;
      disp[i].x -= ux;
      disp[i].y -= uy;
      disp[j].x += ux;
      disp[j].y += uy;
    }

    // Apply: clamp by temperature + mild centering pull.
    for (let i = 0; i < n; i++) {
      const p = pos.get(entities[i].id)!;
      let dx = disp[i].x - p.x * CENTER;
      let dy = disp[i].y - p.y * CENTER;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const limit = Math.min(d, temp);
      p.x += (dx / d) * limit;
      p.y += (dy / d) * limit;
    }
    temp = Math.max(temp - cool, k * 0.05);
  }

  return pos;
}

// ─── The actual canvas ──────────────────────────────────────────────

interface GraphCanvasProps {
  projectId: string;
  entities: MemoryEntity[];
  selectedEntityId: string | null;
  onSelect: (entityId: string | null) => void;
  /**
   * Dragging from one node to another. The gesture asserts "these two are
   * related" but not HOW, so the canvas never writes an edge itself — it hands
   * the pair to the editor, which collects a predicate and the effective date
   * before anything is persisted. Omit to keep the canvas read-only.
   */
  onConnect?: (subjectId: string, objectId: string) => void;
}

function GraphCanvasInner({
  projectId,
  entities,
  selectedEntityId,
  onSelect,
  onConnect,
}: GraphCanvasProps) {
  // Full edge set so the canvas paints connections without a selection. The
  // seeded 2-hop traversal still drives the highlight when a node is selected.
  const { data: allEdges } = memoryGraphHooks.useListEdges(projectId);
  const { data: traversal } = memoryGraphHooks.useTraverse(
    projectId,
    selectedEntityId ? { entityId: selectedEntityId, hops: 2 } : null,
  );

  const entityById = useMemo(() => {
    const m = new Map<string, MemoryEntity>();
    for (const e of entities) m.set(e.id, e);
    return m;
  }, [entities]);

  // Edges that connect two entities currently in view (entity↔entity only —
  // literal-object edges have no target node to draw to).
  const visibleEdges = useMemo(() => {
    if (!allEdges) return [];
    return allEdges.filter(
      (te) => te.object && entityById.has(te.subject.id) && entityById.has(te.object.id),
    );
  }, [allEdges, entityById]);

  // Degree per entity → node size.
  const degree = useMemo(() => {
    const d = new Map<string, number>();
    for (const te of visibleEdges) {
      d.set(te.subject.id, (d.get(te.subject.id) ?? 0) + 1);
      d.set(te.object!.id, (d.get(te.object!.id) ?? 0) + 1);
    }
    return d;
  }, [visibleEdges]);

  // Edge IDs in the selected node's 2-hop neighborhood (highlight set).
  const highlightedEdgeIds = useMemo(() => {
    if (!selectedEntityId || !traversal) return new Set<string>();
    return new Set(traversal.map((te) => te.id));
  }, [selectedEntityId, traversal]);

  // Force layout — recomputed when the entity set or the connecting edges
  // change. Deterministic, so the same graph looks the same every load.
  const positions = useMemo(
    () =>
      forceLayout(
        entities,
        visibleEdges.map((te) => ({ source: te.subject.id, target: te.object!.id })),
      ),
    [entities, visibleEdges],
  );

  const initialNodes: Node[] = useMemo(() => {
    return entities.map((e): Node => {
      const deg = degree.get(e.id) ?? 0;
      const size = 26 + Math.min(deg, 8) * 4; // 26..58px by degree
      return {
        id: e.id,
        type: 'entity',
        position: positions.get(e.id) ?? { x: 0, y: 0 },
        data: { entity: e, selected: e.id === selectedEntityId, size },
        // Center the gem on its position (label flows below, width 0).
        draggable: true,
      };
    });
  }, [entities, positions, degree, selectedEntityId]);

  const initialEdges: Edge[] = useMemo(() => {
    const hasSelection = selectedEntityId !== null;
    return visibleEdges.map((te): Edge => {
      const src = entityById.get(te.subject.id)!;
      const dst = entityById.get(te.object!.id)!;
      const retired = !!te.validTo;
      const highlighted = hasSelection && highlightedEdgeIds.has(te.id);
      const color = blend(typeColor(src.type), typeColor(dst.type));
      return {
        id: te.id,
        source: te.subject.id,
        target: te.object!.id,
        type: 'relationship',
        animated: highlighted,
        data: { color, label: te.predicate, highlighted, retired },
      } as Edge;
    });
  }, [visibleEdges, entityById, selectedEntityId, highlightedEdgeIds]);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  // Re-sync when props (filtered list, selection, traversal) change, else the
  // canvas would show stale nodes after the operator filters the list.
  useEffect(() => { setNodes(initialNodes); }, [initialNodes, setNodes]);
  useEffect(() => { setEdges(initialEdges); }, [initialEdges, setEdges]);

  if (entities.length === 0) {
    return (
      <div
        className="rounded-md border flex flex-col items-center justify-center text-center"
        style={{ height: 640, background: GRAPH_BG, borderColor: 'rgba(80,100,150,0.25)' }}
      >
        <Sparkles className="size-10 mb-3" style={{ color: 'rgba(124,156,240,0.6)' }} />
        <p className="text-sm font-medium" style={{ color: '#C7D3EA' }}>
          {t('No graph yet')}
        </p>
        <p className="text-xs mt-1 max-w-[280px]" style={{ color: 'rgba(150,165,200,0.7)' }}>
          {t('Entities appear here as memories are extracted into the knowledge graph.')}
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-md border overflow-hidden memory-graph-canvas"
      style={{ height: 640, background: GRAPH_BG, borderColor: 'rgba(80,100,150,0.25)' }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={(_, n) => onSelect(n.id)}
        onPaneClick={() => onSelect(null)}
        nodeOrigin={[0.5, 0.5]}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        proOptions={{ hideAttribution: true }}
        minZoom={0.15}
        maxZoom={2.5}
        nodesConnectable={!!onConnect}
        onConnect={(c) => {
          if (c.source && c.target && c.source !== c.target) {
            onConnect?.(c.source, c.target);
          }
        }}
        elementsSelectable
        style={{ background: 'transparent' }}
      >
        {/* Faint star/particle scatter on the deep-navy field. */}
        <Background
          variant={BackgroundVariant.Dots}
          gap={28}
          size={1}
          color="rgba(120, 150, 220, 0.18)"
        />
        <Controls
          showInteractive={false}
          className="!bg-[rgba(15,22,40,0.85)] !border !border-[rgba(90,110,160,0.3)] [&>button]:!bg-transparent [&>button]:!border-[rgba(90,110,160,0.25)] [&>button]:!text-slate-300 [&_svg]:!fill-slate-300"
        />
      </ReactFlow>
    </div>
  );
}

// Deep navy, radially darkened toward the edges — not flat black.
const GRAPH_BG =
  'radial-gradient(ellipse at 50% 40%, #0E1830 0%, #0A1124 45%, #070B16 100%)';

export function GraphCanvas(props: GraphCanvasProps) {
  // @xyflow/react requires a Provider at the boundary; wrapping here keeps the
  // caller agnostic to the layout library.
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
