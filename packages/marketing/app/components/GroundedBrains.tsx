import { Button } from "./Button";

/**
 * Specialized Brains — the first REAL benchmark number on the site, held to the
 * same discipline as /benchmarks: reproducible or it doesn't ship. Framing is
 * grounding-first (enterprise): every answer traces to the brain's data; the
 * cost/accuracy result is the supporting evidence, and the whole thing links to
 * the public, runnable harness so the claim is verifiable, not asserted.
 */

const ROWS: {
  answerer: string;
  brain: boolean;
  accuracy: string;
  cost: string;
  highlight?: boolean;
}[] = [
  { answerer: "Llama 3.1 8B (local)", brain: false, accuracy: "0.0%", cost: "$0.0007" },
  { answerer: "GPT-4o (frontier)", brain: false, accuracy: "0.0%", cost: "$0.0012" },
  { answerer: "Llama 3.1 8B (local)", brain: true, accuracy: "96.5%", cost: "$0.0007", highlight: true },
  { answerer: "GPT-4o (frontier)", brain: true, accuracy: "96.5%", cost: "$0.0018" },
];

const REPO = "https://github.com/ThinkfleetAI/memmesh-benchmarks";

export function GroundedBrains() {
  return (
    <section className="border-b border-ink/10 bg-paper-100">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="measure">
          <p className="eyebrow text-ink/45">Specialized brains</p>
          <h2 className="display-lg mt-5 text-ink">
            Grounded domain answers you can verify.
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            A brain is a ready-made memory for one domain — the facts for a
            subject like SEC filings, plus the know-how to use them. Point any AI
            model at it, and every answer comes straight from that brain&apos;s
            data, and only that brain&apos;s data. No made-up numbers — every
            answer links back to the exact source it came from.
          </p>
        </div>

        <div className="mt-14 grid gap-12 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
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
                {ROWS.map((r, i) => (
                  <tr
                    key={i}
                    className={`border-b border-ink/10 ${
                      r.highlight ? "bg-brand-500/10" : ""
                    }`}
                  >
                    <td className="py-4 pr-6 text-sm text-ink/80">{r.answerer}</td>
                    <td className="px-4 py-4 text-center">
                      {r.brain ? (
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand-500" />
                      ) : (
                        <span className="text-ink/25">—</span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-4 text-right font-mono text-sm ${
                        r.highlight ? "font-semibold text-brand-600" : "text-ink/70"
                      }`}
                    >
                      {r.accuracy}
                    </td>
                    <td className="pl-4 py-4 text-right font-mono text-sm text-ink/60">
                      {r.cost}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 font-mono text-xs leading-relaxed text-ink/45">
              34 SEC-finance questions graded against real 10-K filings
              (data.sec.gov). Same judge, dataset, and prompt across rows.
            </p>
          </div>

          <div className="measure">
            <h3 className="text-xl font-medium text-ink">
              Without the brain, both models score 0%.
            </h3>
            <p className="mt-4 text-ink/60 leading-relaxed">
              That&apos;s the point: these are precise, recent filing figures no
              model holds on its own. So every correct answer is provably the
              brain&apos;s — not the model&apos;s. A small local model with the
              brain matches a frontier model with the same brain at roughly
              2.5&times; lower cost per question ($0.0007 vs $0.0018) — and
              near-free when you self-host the local model.
            </p>
            <p className="mt-4 text-ink/60 leading-relaxed">
              We&apos;re pushing each brain toward 99% — the ceiling is the
              brain&apos;s data, not the model, so every correction we add lifts
              the number without retraining anything.
            </p>
            <p className="mt-4 text-ink/60 leading-relaxed">
              And it doesn&apos;t stop at one brain. The Mesh Router gives a
              single endpoint across every brain a key can reach — owned,
              purchased, or pinned — so one call routes and pulls across all of
              them, with per-brain provenance on every result.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button href={REPO} variant="primary">
                Reproduce it yourself →
              </Button>
              <Button href="/benchmarks" variant="ghost">
                How we measure
              </Button>
            </div>
            <p className="mt-4 font-mono text-xs text-ink/40">
              Full dataset, harness &amp; per-question verdicts are public.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
