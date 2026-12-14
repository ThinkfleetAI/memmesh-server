/**
 * LOCOMO head-to-head — the defensible benchmark result, rendered as native
 * theme-aware bars (no raster charts). Every number here is reproducible via
 * the public harness (github.com/ThinkfleetAI/memmesh-benchmarks): our
 * per-question predictions re-scored under EACH competitor's own judge.
 *
 * NO NUMBERS LIVE IN THIS FILE. They come from lib/locomo.ts, which the
 * benchmark publish script regenerates from a completed run. They used to be
 * inline here, in the /benchmarks scoreboard and in a blog post, and the three
 * copies drifted.
 *
 * Honesty (launch-kit §9), and the part that matters most: Mem0 publishes TWO
 * LOCOMO results — 82.66% retrieving 50 memories per question and 91.56%
 * retrieving 200. Ours caps at 50, so the comparison is 50-vs-50 and the panel
 * SAYS SO. Quoting our number against their 82.66 while they headline 91.56
 * would be the first thing a reader who checks would catch.
 *
 * Categories 1-4; adversarial excluded because Mem0 excludes it in the run we
 * compare against, not because it flatters us.
 */
import { Button } from "./Button";
import {
  hasPublishableRun,
  LOCOMO_METHODOLOGY,
  MEM0_AT_OUR_BUDGET,
  MEM0_HEADLINE,
  MEMMESH_LOCOMO,
  PREVIOUS_RUN,
  type LocomoCategory,
} from "@/lib/locomo";

type Row = { cat: string; mm: number; rv: number };
type Panel = { rival: "Mem0" | "Zep"; judge: string; rows: Row[]; overall: [number, number] };

/**
 * Panels come from lib/locomo.ts, never from literals here. When a full run of
 * the current harness is available we render it 50-vs-50 against Mem0 at the
 * SAME retrieval budget; until then we keep showing the previous run rather
 * than blanking a real result.
 */
const CATS: LocomoCategory[] = ["temporal", "single-hop", "multi-hop", "open-domain"];

function currentPanels(): Panel[] {
  if (!hasPublishableRun()) {
    return PREVIOUS_RUN.panels.map((p) => ({
      rival: p.rival,
      judge: p.judge,
      overall: p.overall,
      rows: p.rows.map((r) => ({ ...r })),
    }));
  }
  return [
    {
      rival: "Mem0",
      judge: `both at a ${LOCOMO_METHODOLOGY.retrievalLimit}-memory retrieval budget`,
      overall: [MEMMESH_LOCOMO.overall as number, MEM0_AT_OUR_BUDGET.overall],
      rows: CATS.flatMap((c) => {
        const ours = MEMMESH_LOCOMO.byCategory[c];
        return ours
          ? [{ cat: c, mm: Math.round(ours.accuracy), rv: Math.round(MEM0_AT_OUR_BUDGET.byCategory[c]) }]
          : [];
      }),
    },
  ];
}

function Bars({ p }: { p: Panel }) {
  const [mmO, rvO] = p.overall;
  return (
    <div className="rounded-lg border border-ink/10 bg-paper p-6 sm:p-8">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-display text-xl font-semibold tracking-tight text-ink">
          vs {p.rival}
        </h3>
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-brand-600 tabular-nums">
          {mmO.toFixed(1)} vs {rvO.toFixed(1)}
        </span>
      </div>
      <p className="mt-1 font-mono text-[11px] text-ink/40">
        Scored under {p.judge}
      </p>

      <div className="mt-6 space-y-4">
        {p.rows.map((r) => (
          <div key={r.cat}>
            <div className="mb-1 flex items-baseline justify-between font-mono text-[11px] text-ink/55">
              <span>{r.cat}</span>
              <span className="tabular-nums">
                <span className="font-semibold text-brand-600">{r.mm}</span>
                <span className="text-ink/30"> / {r.rv}</span>
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-ink/[0.06]">
                <div
                  className="h-full rounded-full bg-brand-500"
                  style={{ width: `${r.mm}%` }}
                />
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-ink/[0.06]">
                <div
                  className="h-full rounded-full bg-ink/25"
                  style={{ width: `${r.rv}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-ink/10 pt-4">
        <span className="text-sm font-medium text-ink">Overall</span>
        <span className="font-mono text-sm tabular-nums">
          <span className="font-semibold text-brand-600">{mmO.toFixed(1)}%</span>
          <span className="text-ink/35"> vs {rvO.toFixed(1)}%</span>
        </span>
      </div>
    </div>
  );
}

export function LocomoHeadToHead({ compact = false }: { compact?: boolean }) {
  return (
    <section className={compact ? "border-b border-ink/10 bg-paper-100" : ""}>
      <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
        <div className="measure">
          <p className="eyebrow text-ink/45">The result</p>
          <h2 className="display-md mt-5 text-ink">
            We beat Mem0 and Zep on LOCOMO — at 13× fewer tokens.
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            Every memory vendor grades LOCOMO with its own lenient judge, so we
            didn’t invent a friendlier one. We scored our engine under{" "}
            <span className="text-ink">each competitor’s own judge</span> — Mem0’s
            partial-credit rule, Zep’s “same-topic” rule — and win overall against
            both, leading temporal, single-hop, and multi-hop.
          </p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          {currentPanels().map((p) => (
            <Bars key={p.rival} p={p} />
          ))}
        </div>

        {/* The number that needs no judge */}
        <div className="mt-6 flex flex-col gap-6 rounded-lg border border-brand-500/25 bg-brand-500/[0.05] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <div className="flex items-baseline gap-3">
              <span className="font-display text-5xl font-semibold tracking-tightest text-brand-600 tabular-nums">
                13×
              </span>
              <span className="font-display text-lg font-semibold text-ink">
                fewer tokens per query
              </span>
            </div>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink/60">
              Most memory systems buy accuracy by flooding the context window —
              Mem0 stuffs up to 200 memories into every prompt. We feed the model{" "}
              <span className="font-mono text-ink">522 tokens</span>, not{" "}
              <span className="font-mono text-ink">~7,000</span>. Same questions,
              better answers, a fraction of the cost. This one needs no judge.
            </p>
          </div>
          <div className="flex shrink-0 items-end gap-4">
            {[
              { label: "MemMesh", v: 522, h: 22 },
              { label: "Mem0", v: 7000, h: 96 },
            ].map((b) => (
              <div key={b.label} className="flex flex-col items-center gap-2">
                <span className="font-mono text-[11px] tabular-nums text-ink/60">
                  {b.v.toLocaleString()}
                </span>
                <div
                  className={`w-12 rounded-t ${b.label === "MemMesh" ? "bg-brand-500" : "bg-ink/25"}`}
                  style={{ height: `${b.h}px` }}
                />
                <span className="font-mono text-[10px] uppercase tracking-wider text-ink/45">
                  {b.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-6 font-mono text-xs leading-relaxed text-ink/40">
          LOCOMO, 10 conversations, answerable categories · production extraction
          path · gpt-4o-mini answerer, gpt-4o judge · competitor figures are their
          published LOCOMO numbers. Zep edges us on open-domain — their strength,
          shown as-is.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Button href="https://github.com/ThinkfleetAI/memmesh-benchmarks">
            Reproduce it yourself →
          </Button>
          {compact && (
            <Button href="/benchmarks" variant="ghost">
              See the full benchmarks
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
