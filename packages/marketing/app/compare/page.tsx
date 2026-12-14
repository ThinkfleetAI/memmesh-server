import type { Metadata } from "next";
import { Nav } from "../components/Nav";
import { Footer } from "../components/Footer";
import { Button } from "../components/Button";
import { SITE } from "@/lib/content";

export const metadata: Metadata = {
  title: "MemMesh vs. memory layers — compare",
  description:
    "Most AI memory layers store and retrieve. MemMesh remembers, predicts what's next with calibrated confidence, abstains when it shouldn't guess, and proves what it knew. A capability comparison — not a benchmark.",
};

/**
 * Comparison page. Brand discipline (launch-kit §9): capability comparison,
 * NO fabricated benchmark numbers. Competitor mentions are factual and
 * architectural, mirroring the researched feature matrix in
 * memmesh-benchmarks/COMPARISON.md — competitors are credited (✓) wherever they
 * genuinely ship a capability, marked "partial" where it's optional/uneven, and
 * only "—" where they don't do it at all. Never disparaging, never quantified
 * beyond what's publicly true. The moat rows (predict-anything, calibration,
 * abstention, outcome loop) are the ones every store-and-retrieve layer leaves
 * blank. Snapshot dated below; corrections welcome via the public repo.
 */

type Cell = boolean | "partial";

// Column order: MemMesh first (highlighted), then the named memory layers.
const SYSTEMS = ["MemMesh", "Mem0", "Zep", "Letta", "OpenAI Memory"] as const;

// values[] aligns to SYSTEMS. Sourced from memmesh-benchmarks/COMPARISON.md.
const ROWS: { capability: string; values: Cell[] }[] = [
  { capability: "Cross-session memory (store + retrieve)", values: [true, true, true, true, true] },
  { capability: "Hybrid retrieval (BM25 + vector)", values: [true, false, "partial", false, "partial"] },
  { capability: "Cross-encoder reranking", values: [true, false, false, false, "partial"] },
  { capability: "Knowledge graph (entities + edges)", values: [true, "partial", true, false, false] },
  { capability: "Bi-temporal replay (point-in-time “as of”)", values: [true, false, true, false, false] },
  { capability: "Belief revision (auto-supersede contradictions)", values: [true, "partial", true, false, "partial"] },
  { capability: "Reflection / insight synthesis", values: [true, false, "partial", false, "partial"] },
  { capability: "Predict any declared target from history", values: [true, false, false, false, false] },
  { capability: "Calibrated confidence + abstention", values: [true, false, false, false, false] },
  { capability: "Outcome loop (decision → outcome → recalibrate)", values: [true, false, false, false, false] },
  { capability: "Provenance on every answer", values: [true, false, "partial", false, false] },
  { capability: "GDPR export + erasure / compliance packs", values: [true, "partial", "partial", false, "partial"] },
];

function Mark({ on }: { on: Cell }) {
  if (on === "partial") {
    return (
      <span aria-label="partial" className="font-mono text-xs text-ink/40">
        partial
      </span>
    );
  }
  return on ? (
    <span aria-label="yes" className="inline-block h-1.5 w-1.5 rounded-full bg-brand-500" />
  ) : (
    <span aria-label="no" className="text-ink/25">
      —
    </span>
  );
}

const PILLARS: { title: string; body: string }[] = [
  {
    title: "It predicts — not just recalls",
    body: "A vector-recall layer answers “what did I store about this subject?” MemMesh also answers “what will this subject do next?” Declare any target — a churn event, a next-order amount, a next-visit time, an anomaly — and the engine predicts it from the subject's history. No model to pick, no per-outcome pipeline to build.",
  },
  {
    title: "It abstains — the honest default",
    body: "Every other memory tool will happily return something. MemMesh treats “not enough signal” as a first-class answer: it returns an abstention with a reason instead of a confident guess. In regulated and high-stakes work, an honest “I don't know yet” is the feature.",
  },
  {
    title: "It proves what it knew — provenance + bi-temporal",
    body: "Every prediction carries the evidence it was derived from and an as-of snapshot of what was known at decision time. You can replay any past decision exactly. That's the audit story store-and-retrieve memory can't tell.",
  },
];

export default function ComparePage() {
  return (
    <>
      <Nav />
      <main>
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <p className="eyebrow text-ink/45">Compare</p>
            <h1 className="display-lg mt-5 max-w-3xl text-ink">
              Most memory layers store and retrieve. MemMesh predicts — and knows
              when not to.
            </h1>
            <p className="measure mt-5 text-lg leading-relaxed text-ink/60">
              Vector-recall memory layers — Mem0, Zep, and the rest — give an
              agent a place to remember. MemMesh is a memory engine that also
              forecasts what's next with calibrated confidence, discovers
              behaviors nobody defined, abstains when the signal is thin, and can
              prove what it knew at any point in time.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button href={SITE.appUrl} external>
                Start free
              </Button>
              <Button href={SITE.docsUrl} variant="ghost" external>
                Read the docs
              </Button>
            </div>
          </div>
        </section>

        <section className="border-b border-ink/10 bg-paper-100">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">Capability comparison</p>
              <h2 className="display-md mt-5 text-ink">
                Where the line actually falls.
              </h2>
            </div>
            <div className="mt-12 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="border-y border-ink/15">
                    <th className="py-4 pr-6 font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Capability
                    </th>
                    {SYSTEMS.map((sys, i) => (
                      <th
                        key={sys}
                        className={`px-5 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider ${
                          i === 0
                            ? "rounded-t bg-brand-500/10 text-brand-600"
                            : "text-ink/45"
                        }`}
                      >
                        {sys}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((r) => (
                    <tr key={r.capability} className="border-b border-ink/10">
                      <td className="py-4 pr-6 text-sm text-ink/80">
                        {r.capability}
                      </td>
                      {r.values.map((v, i) => (
                        <td
                          key={SYSTEMS[i]}
                          className={`px-5 py-4 text-center ${
                            i === 0 ? "bg-brand-500/5" : ""
                          }`}
                        >
                          <Mark on={v} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-8 font-mono text-xs text-ink/40">
              Capability comparison, not a benchmark — no performance numbers are
              claimed here. Competitor columns reflect each system's publicly
              documented capabilities as of July 2026; “partial” means optional,
              uneven, or plan-gated. Fast-moving space — corrections welcome via
              the{" "}
              <a
                href="https://github.com/ThinkfleetAI/memmesh-benchmarks/blob/main/COMPARISON.md"
                className="underline decoration-ink/20 underline-offset-2 hover:text-ink/60"
              >
                public feature matrix
              </a>
              . Published, reproducible benchmarks follow as the calibration
              story matures.
            </p>
          </div>
        </section>

        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">The three things they can't do</p>
              <h2 className="display-md mt-5 text-ink">
                Remembering is table stakes. This is the moat.
              </h2>
            </div>
            <div className="mt-14 grid gap-px overflow-hidden rounded-lg bg-ink/10 sm:grid-cols-3">
              {PILLARS.map((p) => (
                <div key={p.title} className="bg-paper p-8">
                  <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                    {p.title}
                  </h3>
                  <p className="mt-4 text-sm leading-relaxed text-ink/60">
                    {p.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-24">
          <div className="mx-auto max-w-6xl px-6">
            <div className="measure">
              <h2 className="display-md text-ink">
                Bring the memory you already have.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-ink/60">
                MemMesh ingests the same observations you'd put in any memory
                layer — and turns them into predictions, behaviors, and an
                auditable record. Migrating is feeding it your data.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button href={SITE.appUrl} external>
                  Start free
                </Button>
                <Button href={`${SITE.docsUrl}/quickstart`} variant="ghost" external>
                  Quickstart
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
