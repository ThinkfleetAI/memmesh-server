/**
 * Sankey model for the Relationship Graph "Flow" view.
 *
 * The knowledge graph is a set of subject → predicate → object triples, which
 * maps cleanly onto a three-column Sankey: source entities on the left, the
 * relationship types (predicates) in the middle, and object entities/literals
 * on the right. Ribbon width is proportional to how many edges flow through
 * each connection, so at a glance you see which relationships dominate and
 * which entities are most connected.
 *
 * This module is pure (no React, no DOM): `buildSankeyModel` aggregates the raw
 * edges into an abstract graph with top-N + "Other"/"+N more" bucketing, and
 * `layoutSankey` turns that into pixel geometry (node rects + ribbon paths) for
 * a given canvas size. Kept separate so the layout math is unit-testable.
 */
import { GraphTraversalEdge } from '@activepieces/shared';

export type SankeyColumn = 'source' | 'predicate' | 'target';

export type SankeyNode = {
  /** Stable key within the model. */
  id: string;
  label: string;
  column: SankeyColumn;
  value: number;
  /** Present for source/target nodes backed by a real entity (→ clickable). */
  entityId?: string;
  /** Present for target nodes that are literal values (not entities). */
  isLiteral?: boolean;
  /** True for the aggregated "+N more" / "Other" bucket nodes. */
  isBucket?: boolean;
  /** How many underlying items a bucket collapses (for the "+N more" label). */
  bucketCount?: number;
  /** Predicate color — set on predicate nodes so the bar matches its ribbons. */
  color?: string;
};

export type SankeyLink = {
  sourceId: string;
  targetId: string;
  value: number;
  predicate: string;
  color: string;
};

export type PredicateStat = {
  predicate: string;
  count: number;
  pct: number;
  color: string;
};

export type SankeyModel = {
  nodes: SankeyNode[];
  links: SankeyLink[];
  /** All relationship types by frequency (for the legend), colored consistently. */
  predicateStats: PredicateStat[];
  totals: {
    sources: number;
    predicates: number;
    targets: number;
    edges: number;
  };
};

export type SankeyBuildOptions = {
  maxSources?: number;
  maxPredicates?: number;
  maxTargets?: number;
};

/**
 * Ribbon/predicate palette — warm-to-cool spread that reads well on the dark
 * canvas and roughly mirrors the design mock (coral "Ordered", teal "Placed
 * order of", …). Predicates past the palette wrap; the "Other" bucket is grey.
 */
const PREDICATE_PALETTE = [
  '#F08A6B', // coral
  '#2FB3A8', // teal
  '#3E4C74', // navy
  '#E6C15A', // gold
  '#E8975A', // orange
  '#8B7FD6', // violet
  '#63BE7B', // green
  '#C77D9A', // rose
  '#5BA8D6', // sky
  '#B08968', // clay
];
const OTHER_COLOR = '#8A94A6';
const MORE_COLOR = '#4B5563';

const SOURCE_MORE = '__source_more__';
const TARGET_MORE = '__target_more__';
const PREDICATE_OTHER = '__predicate_other__';

function targetKey(edge: GraphTraversalEdge): { key: string; label: string; entityId?: string; isLiteral: boolean } {
  if (edge.object) {
    return { key: `e:${edge.object.id}`, label: edge.object.canonicalName, entityId: edge.object.id, isLiteral: false };
  }
  const lit = edge.objectLiteral ?? '';
  return { key: `l:${lit}`, label: lit, isLiteral: true };
}

function topN<T>(items: T[], n: number, value: (t: T) => number): { kept: T[]; rest: T[] } {
  const sorted = [...items].sort((a, b) => value(b) - value(a));
  return { kept: sorted.slice(0, n), rest: sorted.slice(n) };
}

/**
 * Aggregate live edges into the abstract Sankey graph. Only current edges
 * (validTo == null) are counted, matching the "current view" convention used
 * elsewhere in the graph UI.
 */
export function buildSankeyModel(
  edges: GraphTraversalEdge[],
  opts: SankeyBuildOptions = {},
): SankeyModel {
  const maxSources = opts.maxSources ?? 10;
  const maxPredicates = opts.maxPredicates ?? 6;
  const maxTargets = opts.maxTargets ?? 12;

  const live = edges.filter((e) => !e.validTo && e.subject);

  // ── Aggregate raw counts ─────────────────────────────────────────────────
  const sources = new Map<string, { id: string; label: string; value: number }>();
  const targets = new Map<string, { id: string; label: string; value: number; entityId?: string; isLiteral: boolean }>();
  const predicates = new Map<string, number>();

  type RawAB = { subjectId: string; predicate: string; value: number };
  type RawBC = { predicate: string; targetKey: string; value: number };
  const ab = new Map<string, RawAB>();
  const bc = new Map<string, RawBC>();

  for (const e of live) {
    const sId = `e:${e.subject.id}`;
    const src = sources.get(sId) ?? { id: sId, label: e.subject.canonicalName, value: 0 };
    src.value += 1;
    sources.set(sId, src);

    const tk = targetKey(e);
    const tgt = targets.get(tk.key) ?? { id: tk.key, label: tk.label, value: 0, entityId: tk.entityId, isLiteral: tk.isLiteral };
    tgt.value += 1;
    targets.set(tk.key, tgt);

    predicates.set(e.predicate, (predicates.get(e.predicate) ?? 0) + 1);

    const abKey = `${sId}|${e.predicate}`;
    const abv = ab.get(abKey) ?? { subjectId: sId, predicate: e.predicate, value: 0 };
    abv.value += 1;
    ab.set(abKey, abv);

    const bcKey = `${e.predicate}|${tk.key}`;
    const bcv = bc.get(bcKey) ?? { predicate: e.predicate, targetKey: tk.key, value: 0 };
    bcv.value += 1;
    bc.set(bcKey, bcv);
  }

  // ── Predicate colors + legend stats (colored before bucketing so the legend
  //    and ribbons agree) ────────────────────────────────────────────────────
  const predicateList = [...predicates.entries()].sort((a, b) => b[1] - a[1]);
  const totalEdges = live.length;
  const colorOf = new Map<string, string>();
  predicateList.forEach(([pred], i) => colorOf.set(pred, PREDICATE_PALETTE[i % PREDICATE_PALETTE.length]));
  const predicateStats: PredicateStat[] = predicateList.map(([predicate, count]) => ({
    predicate,
    count,
    pct: totalEdges > 0 ? Math.round((count / totalEdges) * 100) : 0,
    color: colorOf.get(predicate)!,
  }));

  // ── Bucket the three columns ─────────────────────────────────────────────
  const { kept: keptSources, rest: restSources } = topN([...sources.values()], maxSources, (s) => s.value);
  const { kept: keptTargets, rest: restTargets } = topN([...targets.values()], maxTargets, (t) => t.value);
  const keptPredicates = new Set(predicateList.slice(0, maxPredicates).map(([p]) => p));
  const hasOtherPredicate = predicateList.length > maxPredicates;

  const keptSourceIds = new Set(keptSources.map((s) => s.id));
  const keptTargetIds = new Set(keptTargets.map((t) => t.id));

  // Node ids are scoped by column ("s:"/"p:"/"t:") so an entity that is both a
  // subject and an object gets a distinct node in each column instead of one
  // colliding id.
  const remapSource = (id: string) => (keptSourceIds.has(id) ? `s:${id}` : SOURCE_MORE);
  const remapTarget = (id: string) => (keptTargetIds.has(id) ? `t:${id}` : TARGET_MORE);
  const remapPredicate = (p: string) => (keptPredicates.has(p) ? `p:${p}` : PREDICATE_OTHER);
  const predColor = (p: string) => (keptPredicates.has(p) ? colorOf.get(p)! : OTHER_COLOR);

  // ── Nodes ────────────────────────────────────────────────────────────────
  const nodes: SankeyNode[] = [];
  for (const s of keptSources) nodes.push({ id: `s:${s.id}`, label: s.label, column: 'source', value: s.value, entityId: s.id.slice(2) });
  if (restSources.length > 0) {
    nodes.push({
      id: SOURCE_MORE,
      label: `+${restSources.length} more`,
      column: 'source',
      value: restSources.reduce((a, s) => a + s.value, 0),
      isBucket: true,
      bucketCount: restSources.length,
    });
  }

  for (const [pred] of predicateList.filter(([p]) => keptPredicates.has(p))) {
    nodes.push({ id: `p:${pred}`, label: pred, column: 'predicate', value: predicates.get(pred)!, color: colorOf.get(pred)! });
  }
  if (hasOtherPredicate) {
    const otherPreds = predicateList.filter(([p]) => !keptPredicates.has(p));
    nodes.push({
      id: PREDICATE_OTHER,
      label: 'Other',
      column: 'predicate',
      value: otherPreds.reduce((a, [, c]) => a + c, 0),
      isBucket: true,
      bucketCount: otherPreds.length,
      color: OTHER_COLOR,
    });
  }

  for (const tgt of keptTargets) {
    nodes.push({
      id: `t:${tgt.id}`,
      label: tgt.label,
      column: 'target',
      value: tgt.value,
      entityId: tgt.entityId,
      isLiteral: tgt.isLiteral,
    });
  }
  if (restTargets.length > 0) {
    nodes.push({
      id: TARGET_MORE,
      label: `+${restTargets.length} more`,
      column: 'target',
      value: restTargets.reduce((a, t) => a + t.value, 0),
      isBucket: true,
      bucketCount: restTargets.length,
    });
  }

  // ── Links (re-aggregate through the bucket remapping) ────────────────────
  const abLinks = new Map<string, SankeyLink>();
  for (const v of ab.values()) {
    const sId = remapSource(v.subjectId);
    const pId = remapPredicate(v.predicate);
    const key = `${sId}|${pId}`;
    const existing = abLinks.get(key);
    if (existing) existing.value += v.value;
    else abLinks.set(key, { sourceId: sId, targetId: pId, value: v.value, predicate: v.predicate, color: predColor(v.predicate) });
  }
  const bcLinks = new Map<string, SankeyLink>();
  for (const v of bc.values()) {
    const pId = remapPredicate(v.predicate);
    const tId = remapTarget(v.targetKey);
    const key = `${pId}|${tId}`;
    const existing = bcLinks.get(key);
    if (existing) existing.value += v.value;
    else bcLinks.set(key, { sourceId: pId, targetId: tId, value: v.value, predicate: v.predicate, color: predColor(v.predicate) });
  }

  return {
    nodes,
    links: [...abLinks.values(), ...bcLinks.values()],
    predicateStats,
    totals: {
      sources: sources.size,
      predicates: predicates.size,
      targets: targets.size,
      edges: totalEdges,
    },
  };
}

// ── Layout ───────────────────────────────────────────────────────────────

export type LaidOutNode = SankeyNode & { x: number; y: number; w: number; h: number };
export type LaidOutLink = SankeyLink & { path: string; sy: number; ty: number; width: number };

export type SankeyLayout = {
  nodes: LaidOutNode[];
  links: LaidOutLink[];
  width: number;
  height: number;
};

export type LayoutOptions = {
  width: number;
  height: number;
  nodeWidth?: number;
  nodeGap?: number;
  /** Room reserved on the left for source labels (they sit left of the bar). */
  marginLeft?: number;
  /** Room reserved on the right for target labels (they sit right of the bar). */
  marginRight?: number;
  padY?: number;
};

const COLUMN_ORDER: SankeyColumn[] = ['source', 'predicate', 'target'];

/** Turn an abstract model into pixel geometry for an SVG of the given size. */
export function layoutSankey(model: SankeyModel, opts: LayoutOptions): SankeyLayout {
  const nodeWidth = opts.nodeWidth ?? 12;
  const gap = opts.nodeGap ?? 10;
  const marginLeft = opts.marginLeft ?? 120;
  const marginRight = opts.marginRight ?? 130;
  const padY = opts.padY ?? 8;
  const { width, height } = opts;

  const byCol: Record<SankeyColumn, SankeyNode[]> = { source: [], predicate: [], target: [] };
  for (const n of model.nodes) byCol[n.column].push(n);
  // Buckets sink to the bottom of their column; otherwise by value desc.
  for (const c of COLUMN_ORDER) {
    byCol[c].sort((a, b) => (a.isBucket ? 1 : 0) - (b.isBucket ? 1 : 0) || b.value - a.value);
  }

  const maxCount = Math.max(1, ...COLUMN_ORDER.map((c) => byCol[c].length));
  const totalValue = Math.max(1, model.totals.edges);
  const availH = Math.max(1, height - padY * 2 - gap * (maxCount - 1));
  const k = availH / totalValue;

  const columnX: Record<SankeyColumn, number> = {
    source: marginLeft,
    predicate: (width - nodeWidth) / 2,
    target: width - marginRight - nodeWidth,
  };

  const laidOut = new Map<string, LaidOutNode>();
  for (const c of COLUMN_ORDER) {
    const col = byCol[c];
    const colHeight = col.reduce((a, n) => a + n.value * k, 0) + gap * Math.max(0, col.length - 1);
    let y = padY + Math.max(0, (height - padY * 2 - colHeight) / 2);
    for (const n of col) {
      const h = Math.max(2, n.value * k);
      const ln: LaidOutNode = { ...n, x: columnX[c], y, w: nodeWidth, h };
      laidOut.set(n.id, ln);
      y += h + gap;
    }
  }

  // Ribbon endpoints: stack outgoing bands on each node's right edge and
  // incoming bands on the left edge, ordered by the far endpoint's position to
  // reduce crossings. Predicate nodes track both sides independently.
  const outOff = new Map<string, number>();
  const inOff = new Map<string, number>();
  const order = (id: string) => laidOut.get(id)?.y ?? 0;

  const links: LaidOutLink[] = [];
  // Each source's outgoing bands stack in target-y order; iterating sources
  // top-to-bottom then means each target's incoming bands also arrive in
  // source-y order — clean stacking on both sides, fewer crossings.
  const sortedLinks = [...model.links].sort((a, b) => order(a.targetId) - order(b.targetId));
  const bySource = new Map<string, SankeyLink[]>();
  for (const l of sortedLinks) {
    (bySource.get(l.sourceId) ?? bySource.set(l.sourceId, []).get(l.sourceId)!).push(l);
  }
  const sourceIdsByY = [...bySource.keys()].sort((a, b) => order(a) - order(b));

  for (const sourceId of sourceIdsByY) {
    const outs = bySource.get(sourceId)!;
    const src = laidOut.get(sourceId);
    if (!src) continue;
    for (const l of outs) {
      const dst = laidOut.get(l.targetId);
      if (!dst) continue;
      const width_ = Math.max(1, l.value * k);
      const so = outOff.get(sourceId) ?? 0;
      const di = inOff.get(l.targetId) ?? 0;
      const sy = src.y + so;
      const ty = dst.y + di;
      outOff.set(sourceId, so + width_);
      inOff.set(l.targetId, di + width_);

      const x0 = src.x + src.w;
      const x1 = dst.x;
      const xc = (x0 + x1) / 2;
      const y0t = sy;
      const y0b = sy + width_;
      const y1t = ty;
      const y1b = ty + width_;
      const path = `M${x0},${y0t} C${xc},${y0t} ${xc},${y1t} ${x1},${y1t} L${x1},${y1b} C${xc},${y1b} ${xc},${y0b} ${x0},${y0b} Z`;
      links.push({ ...l, path, sy, ty, width: width_ });
    }
  }

  return { nodes: [...laidOut.values()], links, width, height };
}
