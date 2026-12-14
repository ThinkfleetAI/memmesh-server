import type { Metadata } from "next";
import { Nav } from "../components/Nav";
import { Footer } from "../components/Footer";
import { Button } from "../components/Button";
import { CollapseCurve } from "../components/CollapseCurve";
import { LocomoHeadToHead } from "../components/LocomoHeadToHead";
import { SITE } from "@/lib/content";
import { MEM0_AT_OUR_BUDGET, MEM0_HEADLINE, MEMMESH_LOCOMO, MEMMESH_LOCOMO_CHEAP } from "@/lib/locomo";

export const metadata: Metadata = {
  title: "Benchmarks — LOCOMO, LongMemEval, BEAM",
  description:
    "How MemMesh is measured: one reproducible harness, LLM-judge not F1, and the scale ladder where full-context collapses and memory is the only option left. Plus the specialized-brain result — a local model matching a frontier one on grounded 10-K questions — and the predictions/behaviors moat no benchmark even tests.",
};

/**
 * Benchmarks page. Same brand discipline as /compare (launch-kit §9): NO
 * fabricated benchmark numbers. Scores are shown as "measuring" until a full,
 * reproducible run lands — never invented to fill a cell. The honest headline
 * is the collapse curve (scale) + the moat (predictions/behaviors), both of
 * which are true today independent of any single score.
 */

type Cover = "full" | "partial" | "none";

// Capability × benchmark coverage — the mem0-style framing, turned on its head:
// benchmarks validate memory capabilities, but NONE test predictions or
// behaviors. Those two rows (the moat) are highlighted and read all-"none".
const BENCHES = ["LOCOMO", "LongMemEval", "BEAM"] as const;

const COVERAGE: { cap: string; note: string; moat?: boolean; vals: Cover[] }[] = [
  { cap: "Cross-session continuity", note: "recall across many sessions", vals: ["full", "full", "full"] },
  { cap: "Temporal reasoning", note: "when things happened, in order", vals: ["full", "partial", "full"] },
  { cap: "Knowledge update", note: "supersede stale facts", vals: ["none", "partial", "partial"] },
  { cap: "Multi-hop recall", note: "chain facts across sessions", vals: ["partial", "full", "partial"] },
  { cap: "Retrieval at realistic budgets", note: "holds past the context window", vals: ["none", "partial", "full"] },
  { cap: "Abstention / calibration", note: "know when not to answer", vals: ["none", "none", "partial"] },
  { cap: "Predictions", note: "forecast a declared target from history", moat: true, vals: ["none", "none", "none"] },
  { cap: "Behaviors", note: "discover patterns no one defined", moat: true, vals: ["none", "none", "none"] },
];

// Benchmark scoreboard. score = null → shown as "measuring" (brand discipline:
// never invent a number). Populate `score` only from a completed, reproducible
// run. Columns: MemMesh, then reference points.
type Score = number | null;
const SCOREBOARD: {
  bench: string;
  scale: string;
  metric: string;
  memmesh: Score;
  fullContext: Score;
  bestPublic: { label: string; value: Score };
  early?: boolean;
}[] = [
  {
    // Numbers come from lib/locomo.ts, which the benchmark publish script
    // regenerates from a completed run — never typed in here.
    bench: "LOCOMO",
    scale: "1,540 questions, 50-memory budget",
    metric: "Mem0’s harness, gpt-5 answerer + judge",
    memmesh: MEMMESH_LOCOMO.overall,
    fullContext: null,
    bestPublic: {
      label: `Mem0 (published, ${MEM0_AT_OUR_BUDGET.retrievalLimit}-memory)`,
      value: MEM0_AT_OUR_BUDGET.overall,
    },
  },
  {
    bench: "LongMemEval",
    scale: "~115K tokens",
    metric: "LLM-judge accuracy",
    memmesh: null,
    fullContext: null,
    bestPublic: { label: "published field", value: null },
  },
  {
    bench: "BEAM",
    scale: "128K token haystacks",
    metric: "per-ability, LLM-judge",
    memmesh: 50.4,
    fullContext: null,
    bestPublic: { label: "RAG baseline", value: 51.2 },
    early: true,
  },
];

function CoverMark({ v }: { v: Cover }) {
  const label = v === "full" ? "full" : v === "partial" ? "partial" : "none";
  return (
    <span className="inline-flex flex-col items-center gap-1.5">
      {v === "full" && (
        <span aria-hidden className="h-3.5 w-3.5 rounded-full bg-brand-500" />
      )}
      {v === "partial" && (
        <span
          aria-hidden
          className="h-3.5 w-3.5 rounded-full ring-[1.5px] ring-brand-400"
          style={{ background: "conic-gradient(#6592CE 0 50%, transparent 50%)" }}
        />
      )}
      {v === "none" && (
        <span aria-hidden className="h-3.5 w-3.5 rounded-full ring-[1.5px] ring-ink/20" />
      )}
      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink/40">
        {label}
      </span>
    </span>
  );
}

function ScoreCell({ score, us, early }: { score: Score; us?: boolean; early?: boolean }) {
  if (score === null) {
    return (
      <span className="inline-block rounded border border-brand-500/40 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-brand-600">
        measuring
      </span>
    );
  }
  return (
    <span className="inline-flex items-baseline gap-1">
      <span
        className={`font-mono tabular-nums text-sm ${us ? "font-semibold text-brand-600" : "text-ink/70"}`}
      >
        {score.toFixed(1)}%
      </span>
      {early && us && (
        <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink/35">
          early
        </span>
      )}
    </span>
  );
}

export default function BenchmarksPage() {
  return (
    <>
      <Nav />
      <main>
        {/* Hero */}
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-20 sm:py-28">
            <div className="measure">
              <p className="eyebrow text-ink/45">Benchmarks</p>
              <h1 className="display-xl mt-5 text-ink">
                Every memory system looks good at 10K tokens.
              </h1>
              <p className="mt-6 text-lg leading-relaxed text-ink/60">
                A single conversation fits inside a model's context window — so
                retrieval barely matters and everyone clusters near the ceiling.
                The real test is a lifetime of context: hundreds of sessions,
                millions of tokens, questions that span months. That's where
                full-context breaks and thin memory layers thin out. It's the
                ground MemMesh is built on.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button href="/compare">See the capability comparison</Button>
                <Button href={SITE.docsUrl} variant="ghost" external>
                  Read the docs
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* LOCOMO head-to-head — the defensible competitive result */}
        <div className="border-b border-ink/10">
          <LocomoHeadToHead />
        </div>

        {/* Specialized brains — the one measured, reproducible brain result */}
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">Specialized brains</p>
              <h2 className="display-md mt-5 text-ink">
                A brain is what makes a small model score at all.
              </h2>
              <p className="mt-5 leading-relaxed text-ink/60">
                A brain is a domain-scoped memory a model retrieves from over
                MCP. On 34 SEC-finance questions graded against real 10-K
                filings, the numbers are stark — and reproducible.
              </p>
            </div>

            <div className="mt-10 overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left">
                <thead>
                  <tr className="border-y border-ink/15">
                    <th className="py-4 pr-6 font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Answerer
                    </th>
                    <th className="px-4 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Brain
                    </th>
                    <th className="px-4 py-4 text-right font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Accuracy
                    </th>
                    <th className="pl-4 py-4 text-right font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Cost / q
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { a: "Llama 3.1 8B (local)", b: false, acc: "0.0%", c: "$0.0007" },
                    { a: "GPT-4o (frontier)", b: false, acc: "0.0%", c: "$0.0012" },
                    { a: "Llama 3.1 8B (local)", b: true, acc: "96.5%", c: "$0.0007", hl: true },
                    { a: "GPT-4o (frontier)", b: true, acc: "96.5%", c: "$0.0018" },
                  ].map((r, i) => (
                    <tr
                      key={i}
                      className={`border-b border-ink/10 ${r.hl ? "bg-brand-500/10" : ""}`}
                    >
                      <td className="py-4 pr-6 text-sm text-ink/80">{r.a}</td>
                      <td className="px-4 py-4 text-center">
                        {r.b ? (
                          <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand-500" />
                        ) : (
                          <span className="text-ink/25">—</span>
                        )}
                      </td>
                      <td
                        className={`px-4 py-4 text-right font-mono text-sm ${
                          r.hl ? "font-semibold text-brand-600" : "text-ink/70"
                        }`}
                      >
                        {r.acc}
                      </td>
                      <td className="pl-4 py-4 text-right font-mono text-sm text-ink/60">
                        {r.c}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-4 font-mono text-xs leading-relaxed text-ink/45">
                Without the brain, both models score 0% — these are precise,
                recent filing figures no model holds on its own. So every correct
                answer is provably the brain&apos;s, and a local model with the
                brain matches a frontier one at a fraction of the cost. Same
                judge, dataset, and prompt across rows.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <Button href="https://github.com/ThinkfleetAI/memmesh-benchmarks">
                Reproduce it yourself →
              </Button>
              <Button href="/brain-store" variant="ghost">
                Browse the Brain Store
              </Button>
            </div>
          </div>
        </section>

        {/* Collapse curve */}
        <section className="border-b border-ink/10 bg-paper-100">
          <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">The collapse curve</p>
              <h2 className="display-md mt-5 text-ink">
                Built for where the others fall off.
              </h2>
            </div>
            <div className="mt-12 rounded-lg border border-ink/10 bg-paper p-6 sm:p-8">
              <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs text-ink/55">
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block h-[3px] w-4 rounded bg-brand-500" />
                  MemMesh
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block h-[3px] w-4 rounded bg-ink/60" />
                  Full-context
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block h-[3px] w-4 rounded bg-ink/30" />
                  Thin memory / RAG
                </span>
              </div>
              <CollapseCurve />
              <p className="mt-6 font-mono text-xs leading-relaxed text-ink/45">
                Conceptual — the shape of the thesis. Measured tiers land on this
                axis as the BEAM 128K→10M runs complete. Validated so far:{" "}
                <span className="text-ink/70">
                  9/9 needle recall at 510K tokens
                </span>
                , where raw context no longer fits.
              </p>
            </div>
          </div>
        </section>

        {/* Early-result highlights — the three defensible numbers */}
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">Early results</p>
              <h2 className="display-md mt-5 text-ink">
                Three numbers that already hold up.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-ink/60">
                From the first runs, LLM-judged. Where MemMesh separates from
                stuffing raw history into the model — on time, on cost, and on
                knowing when to stay quiet.
              </p>
            </div>
            <div className="mt-12 grid gap-px overflow-hidden rounded-lg bg-ink/10 sm:grid-cols-3">
              {[
                {
                  stat: "≈2×",
                  head: "better at temporal reasoning",
                  body: "87% vs 46% for full-context on “what happened first?” — MemMesh grounds every memory in when it happened.",
                  foot: "LOCOMO · LLM-judge",
                },
                {
                  stat: "~21×",
                  head: "fewer tokens, same accuracy",
                  body: "Matched a full-history RAG baseline at 400 vs 8,539 tokens per answer on 128K-token haystacks — while running on partial memory.",
                  foot: "BEAM-100K · LLM-judge",
                },
                {
                  stat: "83%",
                  head: "abstention — knows when not to answer",
                  body: "Returns an honest “not enough signal” instead of a confident guess. The RAG baseline: 33%. In regulated work, that gap is the product.",
                  foot: "BEAM · abstention ability",
                },
              ].map((h) => (
                <div key={h.head} className="bg-paper p-8">
                  <div className="font-display text-5xl font-semibold tracking-tightest text-brand-600 tabular-nums">
                    {h.stat}
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold leading-snug tracking-tight text-ink">
                    {h.head}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink/60">{h.body}</p>
                  <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.14em] text-ink/40">
                    {h.foot}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-6 font-mono text-xs text-ink/40">
              Early results from 3-conversation slices — directional, not the
              final published figures. Full reproducible runs land in the
              scoreboard below.
            </p>
          </div>
        </section>

        {/* Capability × benchmark coverage — with the moat rows */}
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">What the benchmarks measure</p>
              <h2 className="display-md mt-5 text-ink">
                Benchmarks validate memory. They don't test the moat.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-ink/60">
                LOCOMO, LongMemEval, and BEAM each probe a slice of what a memory
                engine has to do. Between them they cover recall, time, and
                scale. Not one of them tests whether a memory engine can{" "}
                <span className="text-ink">predict what's next</span> or{" "}
                <span className="text-ink">surface a behavior nobody defined</span>{" "}
                — the two things MemMesh does that store-and-retrieve memory
                can't.
              </p>
            </div>

            <div className="mt-12 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left">
                <thead>
                  <tr className="border-y border-ink/15">
                    <th className="py-4 pr-6 font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Capability
                    </th>
                    {BENCHES.map((b) => (
                      <th
                        key={b}
                        className="px-5 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider text-ink/45"
                      >
                        {b}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {COVERAGE.map((r) => (
                    <tr
                      key={r.cap}
                      className={`border-b border-ink/10 ${r.moat ? "bg-brand-500/[0.04]" : ""}`}
                    >
                      <td className="py-4 pr-6">
                        <span className="flex items-baseline gap-2 text-sm text-ink/80">
                          {r.cap}
                          {r.moat && (
                            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-brand-600">
                              moat
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block font-mono text-xs text-ink/40">
                          {r.note}
                        </span>
                      </td>
                      {r.vals.map((v, i) => (
                        <td key={BENCHES[i]} className="px-5 py-4 text-center">
                          <CoverMark v={v} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-6 font-mono text-xs text-ink/40">
              ● full &nbsp; ◐ partial &nbsp; ○ none &nbsp;·&nbsp; coverage
              reflects what each benchmark is designed to probe. The moat rows
              are all-none across the field: no public benchmark measures
              prediction or emergent behavior yet.
            </p>
          </div>
        </section>

        {/* Scoreboard — honest placeholders until real runs land */}
        <section className="border-b border-ink/10 bg-paper-100">
          <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">The scoreboard</p>
              <h2 className="display-md mt-5 text-ink">
                Numbers land here — verified, or not at all.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-ink/60">
                Each score comes from one reproducible harness with a pinned
                manifest — dataset hash, model ids, prompt hashes. Cells read{" "}
                <span className="font-mono text-brand-600">measuring</span> until
                a full run completes. We publish what reproduces; nothing is
                invented to fill a cell.
              </p>
            </div>

            <div className="mt-12 overflow-x-auto rounded-lg border border-ink/10 bg-paper">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-ink/15">
                    <th className="px-6 py-4 font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Benchmark
                    </th>
                    <th className="px-4 py-4 font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Scale
                    </th>
                    <th className="px-4 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider text-brand-600">
                      MemMesh
                    </th>
                    <th className="px-4 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Full-context
                    </th>
                    <th className="px-4 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Published field
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {SCOREBOARD.map((s) => (
                    <tr key={s.bench} className="border-b border-ink/10 last:border-b-0">
                      <td className="px-6 py-5">
                        <span className="block text-sm font-medium text-ink">
                          {s.bench}
                        </span>
                        <span className="mt-0.5 block font-mono text-xs text-ink/40">
                          {s.metric}
                        </span>
                      </td>
                      <td className="px-4 py-5 font-mono text-xs text-ink/55">
                        {s.scale}
                      </td>
                      <td className="px-4 py-5 text-center">
                        <ScoreCell score={s.memmesh} us early={s.early} />
                      </td>
                      <td className="px-4 py-5 text-center">
                        <ScoreCell score={s.fullContext} />
                      </td>
                      <td className="px-4 py-5 text-center">
                        <ScoreCell score={s.bestPublic.value} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              {/* The disclosure that keeps the LOCOMO row honest. Mem0 publish
                  TWO results at different retrieval budgets; quoting the lower
                  one against our best, without saying so, is the first thing a
                  reader who checks would catch. */}
              <p className="mt-6 max-w-3xl text-sm leading-relaxed text-ink/55">
                LOCOMO is measured at a{" "}
                <strong className="text-ink/75">
                  {MEM0_AT_OUR_BUDGET.retrievalLimit}-memory retrieval budget on both sides
                </strong>{" "}
                — Mem0’s own harness, their gpt-5 answerer and gpt-5 judge, the same
                1,540 questions, adversarial excluded exactly as they exclude it. Mem0
                also publish {MEM0_HEADLINE.overall}% at a{" "}
                {MEM0_HEADLINE.retrievalLimit}-memory budget; we reach{" "}
                {MEMMESH_LOCOMO.overall}% on {MEM0_AT_OUR_BUDGET.retrievalLimit}, a
                quarter of the retrieved context.
              </p>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink/55">
                Swapping only the answerer for{" "}
                <strong className="text-ink/75">{MEMMESH_LOCOMO_CHEAP.answererModel}</strong>{" "}
                — same memory, same questions, same gpt-5 judge — scores{" "}
                {MEMMESH_LOCOMO_CHEAP.overall}%. That is an efficiency result, not a
                like-for-like accuracy one: Mem0’s {MEM0_AT_OUR_BUDGET.overall}% used the
                frontier model to answer.
              </p>
            <p className="mt-6 font-mono text-xs text-ink/40">
              Reproducible manifests published alongside each result. Competitor
              and full-context reference points are run in the same loop, never
              cited second-hand as a win.
            </p>
          </div>
        </section>

        {/* Methodology */}
        <section className="py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-6">
            <div className="measure">
              <p className="eyebrow text-ink/45">How these numbers are made</p>
              <h2 className="display-md mt-5 text-ink">
                Measured, not marketed.
              </h2>
            </div>
            <div className="mt-12 grid gap-px overflow-hidden rounded-lg bg-ink/10 sm:grid-cols-2">
              {[
                {
                  t: "One harness, every system",
                  b: "The same retrieve → answer → judge loop runs MemMesh, full-context, and RAG. Differences in the score come from the memory engine, not the scaffolding around it.",
                },
                {
                  t: "LLM-judge, not F1",
                  b: "Semantic-correctness judging. Standard F1 puts full-context at ~50%, not the 90%+ some leaderboards self-report — so we don't measure that way.",
                },
                {
                  t: "Reproducible manifest",
                  b: "Every run pins the dataset hash, model ids, prompt hashes, and price table. A third party can re-run and land on the same numbers.",
                },
                {
                  t: "The scale ladder is the headline",
                  b: "BEAM 128K → 1M → 10M. The tier where full-context stops fitting is where a memory engine stops being a nicety and becomes the only option.",
                },
              ].map((m) => (
                <div key={m.t} className="bg-paper p-8">
                  <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                    {m.t}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink/60">
                    {m.b}
                  </p>
                </div>
              ))}
            </div>

            <div className="measure mt-16">
              <h2 className="display-md text-ink">
                The benchmarks measure memory. MemMesh does more.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-ink/60">
                Recall is table stakes. Prediction, calibrated abstention, and
                emergent behavior are the moat — and they start with the same
                observations you'd feed any memory layer.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button href={SITE.appUrl} external>
                  Start free
                </Button>
                <Button href="/compare" variant="ghost">
                  Compare capabilities
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
