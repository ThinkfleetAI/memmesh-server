import type { Metadata } from "next";
import { Nav } from "../components/Nav";
import { Footer } from "../components/Footer";
import { Button } from "../components/Button";
import { SITE } from "@/lib/content";

export const metadata: Metadata = {
  title: "MemMesh Open Source vs. Cloud — editions",
  description:
    "MemMesh Open Source is a durable, local-first memory engine — Apache-2.0, one binary, no vector database, no API key. The Cloud adds the intelligence layer: cross-encoder reranking, prediction with calibrated confidence, behavior mining, multimodal, and compliance. Here's exactly where the line falls.",
};

/**
 * Open Source vs. Cloud editions page.
 * Honesty discipline: the OSS column reflects what the Apache-2.0 engine
 * genuinely ships (store + MCP + semantic search + basic KG + basic
 * consolidation). The "—" rows are the deliberate commercial line — the
 * intelligence layer (reranking, prediction/calibration, behavior mining,
 * multimodal, compliance) stays in the Cloud. Never mark OSS ✓ for a capability
 * that isn't wired in the public repo.
 */

type Cell = boolean | "partial";

const ROWS: { capability: string; oss: Cell; cloud: Cell; note?: string }[] = [
  { capability: "Durable cross-session memory — typed, bi-temporal", oss: true, cloud: true },
  { capability: "Runs 100% local — one binary, SQLite, no API key, no LLM required", oss: true, cloud: "partial", note: "Cloud is managed; self-host/air-gap is an Enterprise option" },
  { capability: "MCP-native — Claude Code, Cursor, Codex, Windsurf", oss: true, cloud: true },
  { capability: "Auto-observe — the engine decides what's worth remembering", oss: true, cloud: true },
  { capability: "Keyword search", oss: true, cloud: true },
  { capability: "Semantic + hybrid retrieval (vector + keyword + recency)", oss: true, cloud: true },
  { capability: "Knowledge graph — entities, edges, point-in-time replay", oss: true, cloud: true },
  { capability: "Basic consolidation / de-duplication", oss: true, cloud: true },
  { capability: "Cross-encoder reranking (accuracy-tuned retrieval)", oss: false, cloud: true },
  { capability: "Multi-hop graph reasoning", oss: false, cloud: true },
  { capability: "Predict any declared target from history", oss: false, cloud: true },
  { capability: "Calibrated confidence + honest abstention", oss: false, cloud: true },
  { capability: "Behavior mining — emergent patterns nobody defined", oss: false, cloud: true },
  { capability: "Multimodal ingestion — image, audio, documents", oss: false, cloud: true },
  { capability: "Compliance packs — HIPAA / FCRA / EU-AI, GDPR export + erasure", oss: false, cloud: true },
  { capability: "Managed cross-device sync + hosting", oss: "partial", cloud: true, note: "OSS syncs if you run both ends yourself" },
  { capability: "Support + SLA", oss: false, cloud: true, note: "OSS: community (GitHub issues)" },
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

export default function OpenSourcePage() {
  return (
    <>
      <Nav />
      <main>
        {/* Hero */}
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <p className="eyebrow text-ink/45">Open Source</p>
            <h1 className="display-lg mt-5 max-w-3xl text-ink">
              Own your agent's memory. Start with the open-source engine.
            </h1>
            <p className="measure mt-5 text-lg leading-relaxed text-ink/60">
              MemMesh Open Source is a durable, local-first memory engine in a
              single Rust binary — Apache-2.0, no vector database, no search
              cluster, no API key. Wire it into Claude Code, Cursor, or Codex in
              one command and your agent stops forgetting. Upgrade to the Cloud
              when you want the intelligence layer: reranked retrieval,
              prediction with calibrated confidence, behavior mining, multimodal,
              and compliance.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button href="#install">Install the open-source engine</Button>
              <Button href={SITE.githubUrl} variant="ghost" external>
                Star on GitHub
              </Button>
            </div>
          </div>
        </section>

        {/* Install / download */}
        <section id="install" className="border-b border-ink/10 bg-paper-100">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">Download &amp; run</p>
              <h2 className="display-md mt-5 text-ink">One command. No Rust toolchain.</h2>
              <p className="mt-5 text-lg leading-relaxed text-ink/60">
                The installer grabs a prebuilt binary for your platform and wires
                MemMesh into every AI tool it detects.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2">
              <div className="rounded-lg border border-ink/10 bg-ink-900 p-6">
                <p className="font-mono text-xs uppercase tracking-wider text-paper/40">
                  macOS · Linux
                </p>
                <pre className="mt-3 overflow-x-auto text-sm text-paper/90">
                  <code>curl -fsSL https://memmesh.ai/install.sh | sh</code>
                </pre>
              </div>
              <div className="rounded-lg border border-ink/10 bg-ink-900 p-6">
                <p className="font-mono text-xs uppercase tracking-wider text-paper/40">
                  Windows · PowerShell
                </p>
                <pre className="mt-3 overflow-x-auto text-sm text-paper/90">
                  <code>irm https://memmesh.ai/install.ps1 | iex</code>
                </pre>
              </div>
            </div>

            <p className="mt-6 text-sm text-ink/50">
              Prebuilt for macOS (Apple Silicon + Intel), Linux (x64 + ARM64),
              and Windows x64. Prefer to build from source or grab a binary
              directly?{" "}
              <a
                href={`${SITE.githubUrl}/releases`}
                className="text-brand-600 underline underline-offset-2"
                target="_blank"
                rel="noreferrer"
              >
                See the releases →
              </a>
            </p>
            <p className="mt-3 text-sm text-ink/50">
              Then <code className="font-mono text-ink/70">memmesh install</code> adds the
              MCP server + an auto-observe hook, and restart your AI tool.
            </p>
          </div>
        </section>

        {/* Comparison */}
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">Editions</p>
              <h2 className="display-md mt-5 text-ink">Where the line falls.</h2>
              <p className="mt-5 text-lg leading-relaxed text-ink/60">
                The open-source engine is a genuinely useful memory store — not a
                crippled demo. The Cloud adds the parts that take a store and make
                it think: accuracy-tuned retrieval, prediction, and compliance.
              </p>
            </div>

            <div className="mt-12 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left">
                <thead>
                  <tr className="border-y border-ink/15">
                    <th className="py-4 pr-6 font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Capability
                    </th>
                    <th className="px-5 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider text-ink/45">
                      Open Source
                    </th>
                    <th className="rounded-t bg-brand-500/10 px-5 py-4 text-center font-mono text-xs font-medium uppercase tracking-wider text-brand-600">
                      Cloud
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((r) => (
                    <tr key={r.capability} className="border-b border-ink/10">
                      <td className="py-4 pr-6 text-sm text-ink/80">
                        {r.capability}
                        {r.note && (
                          <span className="mt-0.5 block text-xs text-ink/40">{r.note}</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-center align-top">
                        <Mark on={r.oss} />
                      </td>
                      <td className="bg-brand-500/[0.04] px-5 py-4 text-center align-top">
                        <Mark on={r.cloud} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-12 flex flex-wrap gap-3">
              <Button href="#install">Get the open-source engine</Button>
              <Button href="/pricing" variant="ghost">
                See Cloud pricing
              </Button>
            </div>
          </div>
        </section>

        {/* Why the line falls here — honest moat framing */}
        <section className="bg-paper-100">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <div className="measure">
              <p className="eyebrow text-ink/45">Why this split</p>
              <h2 className="display-md mt-5 text-ink">
                Open where it earns trust. Cloud where it earns its keep.
              </h2>
            </div>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              <div>
                <h3 className="text-base font-semibold text-ink">A real store, not a teaser</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink/60">
                  The open engine ships durable typed memory, bi-temporal replay,
                  a knowledge graph, semantic search, and MCP-native wiring —
                  enough to run a serious agent entirely on your own machine,
                  forever, for free.
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-ink">The intelligence is the product</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink/60">
                  Reranked retrieval, prediction with calibrated confidence,
                  behavior mining, and compliance packs are where the years of
                  work live. They run in the Cloud (or an Enterprise deployment)
                  and improve with your data.
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-ink">Yours to leave with</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink/60">
                  Apache-2.0 means no lock-in: self-host, fork, embed, and export.
                  The Cloud is an upgrade you choose because it's better — never a
                  hostage situation you're stuck in.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
