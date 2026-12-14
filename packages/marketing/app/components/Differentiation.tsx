import { Button } from "./Button";

/**
 * Named-competitor comparison. HONESTY DISCIPLINE (launch-kit §9): this is a
 * capability comparison from public docs as of the date below — NOT a
 * benchmark, and NOT a hit piece. We credit competitors where they're genuinely
 * strong (Zep's temporal graph + provenance; MemoryLake's provenance; the whole
 * field's recall) and only claim a win on the two axes no named competitor
 * occupies: calibrated prediction, and installable/publishable specialized
 * brains. We deliberately DO NOT include an "open source" row (MemMesh ships
 * open SDKs but a private engine — several competitors are more open) or imply
 * MemMesh is alone on provenance (Zep + MemoryLake both have it).
 *
 * Sources (2026-07): mem0.ai, getzep.com + github/getzep/graphiti, memorylake.ai.
 */

type Mark = "yes" | "partial" | "no";

// Columns, in order. MemMesh last so the eye lands on it.
const COLS = ["Mem0", "Zep", "MemoryLake", "MemMesh"] as const;

const ROWS: { capability: string; note?: string; moat?: boolean; vals: Mark[] }[] = [
  {
    capability: "Cross-session memory",
    vals: ["yes", "yes", "yes", "yes"],
  },
  {
    capability: "Knowledge graph",
    note: "structured, related recall",
    vals: ["partial", "yes", "partial", "yes"],
  },
  {
    capability: "Provenance on every claim",
    note: "trace an answer to its source",
    vals: ["no", "yes", "yes", "yes"],
  },
  {
    capability: "Calibrated forecast of what's next",
    note: "prediction, not just recall",
    moat: true,
    vals: ["no", "no", "no", "yes"],
  },
  {
    capability: "Specialized brains you install & publish",
    note: "a marketplace of domain expertise",
    moat: true,
    vals: ["no", "no", "no", "yes"],
  },
  {
    capability: "Flows + 681 connectors",
    note: "automate memory across your tools — like Activepieces, for memory",
    moat: true,
    vals: ["no", "no", "no", "yes"],
  },
  {
    capability: "Hosted or on-device, private by default",
    vals: ["partial", "no", "partial", "yes"],
  },
];

function MarkCell({ mark, strong }: { mark: Mark; strong?: boolean }) {
  if (mark === "yes")
    return (
      <span
        aria-label="yes"
        className={`inline-block h-2 w-2 rounded-full ${
          strong ? "bg-brand-500" : "bg-ink/70"
        }`}
      />
    );
  if (mark === "partial")
    return (
      <span
        aria-label="partial"
        className="inline-block h-2 w-2 rounded-full border border-ink/40"
      />
    );
  return (
    <span aria-label="no" className="text-ink/25">
      —
    </span>
  );
}

export function Differentiation() {
  return (
    <section className="border-b border-ink/10 bg-paper-100">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="measure">
          <p className="eyebrow text-ink/45">How we compare</p>
          <h2 className="display-lg mt-5 text-ink">
            The field is great at remembering. Two things stay open.
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            Mem0, Zep, and MemoryLake are strong memory layers — Zep&apos;s
            temporal graph and MemoryLake&apos;s provenance are genuinely good.
            But none of them forecast what happens next, and none let you install
            or publish a specialized brain. That&apos;s the ground MemMesh is
            built on.
          </p>
        </div>

        <div className="mt-14 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-y border-ink/15">
                <th className="py-4 pr-6 font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                  Capability
                </th>
                {COLS.map((c) => (
                  <th
                    key={c}
                    className={`px-5 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider ${
                      c === "MemMesh" ? "text-brand-600" : "text-ink/45"
                    }`}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr
                  key={r.capability}
                  className={`border-b border-ink/10 ${
                    r.moat ? "bg-brand-500/[0.06]" : ""
                  }`}
                >
                  <td className="py-4 pr-6 text-sm text-ink/80">
                    <span className={r.moat ? "font-medium text-ink" : ""}>
                      {r.capability}
                    </span>
                    {r.note && (
                      <span className="mt-0.5 block text-xs text-ink/45">
                        {r.note}
                      </span>
                    )}
                  </td>
                  {r.vals.map((m, i) => (
                    <td key={i} className="px-5 py-4 text-center">
                      <MarkCell mark={m} strong={COLS[i] === "MemMesh"} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Legend + honesty footnote */}
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-xs text-ink/45">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-ink/70" /> yes
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full border border-ink/40" />{" "}
            partial
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-ink/25">—</span> no / not advertised
          </span>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-2xl font-mono text-xs leading-relaxed text-ink/40">
            Capability comparison from each product&apos;s public docs, July 2026
            — not a benchmark, and capabilities change. We credit the rest where
            they&apos;re strong and compare only on the axes we&apos;re built for.
          </p>
          <Button href="/blog" variant="ghost">
            Read the full comparisons
          </Button>
        </div>
      </div>
    </section>
  );
}
