import type { Metadata } from "next";
import { ArrowUpRight, Github } from "lucide-react";

import { Nav } from "../components/Nav";
import { Footer } from "../components/Footer";
import { Button } from "../components/Button";
import { DevQuickstart } from "../components/DevQuickstart";
import { SDKS, EXAMPLES, EXAMPLES_REPO, SITE } from "@/lib/content";

export const metadata: Metadata = {
  title: "Examples & SDKs — MemMesh",
  description:
    "Build with MemMesh. An official TypeScript SDK (Python, Go, .NET, and Rust coming), an MCP server, and runnable example apps — semantic recall, prediction, and self-correcting memory in a few lines.",
};

const STATUS_LABEL: Record<string, string> = {
  available: "Available",
  beta: "Beta",
  soon: "Coming soon",
};

export default function ExamplesPage() {
  return (
    <>
      <Nav />
      <main>
        {/* Hero */}
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
            <p className="eyebrow text-ink/45">Developers</p>
            <h1 className="display-xl mt-5 text-ink">Build with memory.</h1>
            <p className="measure mt-6 text-lg leading-relaxed text-ink/60">
              One command to install, three primitives to use — observe, recall,
              search. An official TypeScript SDK today — Python, Go, .NET, and
              Rust on the way — plus an MCP server for any agent framework and a
              growing library of runnable examples.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button href={EXAMPLES_REPO} variant="primary" external>
                <Github className="size-4" /> Example apps
              </Button>
              <Button href={SITE.docsUrl} variant="secondary" external>
                Read the docs <ArrowUpRight className="size-4" />
              </Button>
            </div>
          </div>
        </section>

        {/* SDKs grid */}
        <section id="sdks" className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
            <p className="eyebrow text-ink/45">SDKs</p>
            <h2 className="display-lg mt-5 text-ink">
              Native clients, every stack.
            </h2>
            <p className="measure mt-5 leading-relaxed text-ink/60">
              Each SDK wraps the same engine — memory, prediction, temporal
              knowledge graph — behind an idiomatic client. Same concepts, your
              language.
            </p>

            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {SDKS.map((sdk) => (
                <div
                  key={sdk.lang}
                  className="flex flex-col rounded-lg border border-ink/12 bg-paper-50 p-5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-lg text-ink">{sdk.lang}</h3>
                    <span
                      className={`font-mono text-[10px] uppercase tracking-wider ${
                        sdk.status === "available"
                          ? "text-brand-600"
                          : "text-ink/40"
                      }`}
                    >
                      {STATUS_LABEL[sdk.status]}
                    </span>
                  </div>
                  <code className="mt-3 block overflow-x-auto rounded-md border border-ink/10 bg-paper-100 px-3 py-2 font-mono text-xs text-ink/70">
                    {sdk.install}
                  </code>
                  <p className="mt-3 font-mono text-xs text-ink/45">{sdk.name}</p>
                  <div className="mt-auto pt-4">
                    <a
                      href={sdk.repo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm text-ink/60 transition-colors hover:text-ink"
                    >
                      <Github className="size-3.5" /> Source
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Quickstart (language-tabbed) */}
        <section id="quickstart" className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
            <p className="eyebrow text-ink/45">Quickstart</p>
            <h2 className="display-lg mt-5 text-ink">
              Remember, recall, reflect.
            </h2>
            <p className="measure mt-5 leading-relaxed text-ink/60">
              Seed a memory, search it semantically, and let the engine
              synthesize higher-order insights — in the language you already
              ship.
            </p>
            <div className="mt-10">
              <DevQuickstart sdks={SDKS} />
            </div>
          </div>
        </section>

        {/* Example gallery */}
        <section id="examples" className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="eyebrow text-ink/45">Example apps</p>
                <h2 className="display-lg mt-5 text-ink">
                  Runnable, real, and honest.
                </h2>
              </div>
              <a
                href={EXAMPLES_REPO}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-ink/60 transition-colors hover:text-ink"
              >
                <Github className="size-4" /> All examples
                <ArrowUpRight className="size-3.5" />
              </a>
            </div>

            <div className="mt-12 grid gap-4 md:grid-cols-2">
              {EXAMPLES.map((ex) => (
                <a
                  key={ex.title}
                  href={`${EXAMPLES_REPO}/tree/main/${ex.path}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col rounded-lg border border-ink/12 bg-paper-50 p-6 transition-colors hover:border-ink/25"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl text-ink">{ex.title}</h3>
                    <ArrowUpRight className="size-4 text-ink/30 transition-colors group-hover:text-brand-600" />
                  </div>
                  <p className="mt-3 leading-relaxed text-ink/60">{ex.blurb}</p>
                  <div className="mt-5 flex items-center gap-3 border-t border-ink/10 pt-4">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-ink/40">
                      {ex.lang}
                    </span>
                    <span className="font-mono text-xs text-ink/45">
                      {ex.calls}
                    </span>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* MCP callout */}
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
            <div className="rounded-xl border border-ink/12 bg-paper-50 p-8 sm:p-12">
              <p className="eyebrow text-ink/45">Any agent, no SDK</p>
              <h2 className="display-md mt-4 text-ink">
                Native memory over MCP.
              </h2>
              <p className="measure mt-4 leading-relaxed text-ink/60">
                Wire MemMesh into Claude, Cursor, or any MCP-compatible agent in
                one command — then call{" "}
                <code className="font-mono text-sm text-brand-600">
                  memory_observe
                </code>
                ,{" "}
                <code className="font-mono text-sm text-brand-600">
                  memory_recall
                </code>
                , and{" "}
                <code className="font-mono text-sm text-brand-600">
                  memory_search
                </code>{" "}
                as tools.
              </p>
              <div className="mt-6 flex items-center gap-2 rounded-md border border-ink/15 bg-paper-100 px-4 py-2.5">
                <span className="select-none font-mono text-xs text-ink/35">
                  $
                </span>
                <code className="font-mono text-[13px] text-ink/80">
                  npx @memmesh/cli install
                </code>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
