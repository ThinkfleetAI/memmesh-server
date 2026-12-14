"use client";

import { useState } from "react";

type Tab = { id: string; label: string; code: string };

// MCP install + tool calls (memory_observe / memory_recall / memory_search) and
// an SDK snippet are both drawn from the launch kit + @thinkfleet/memory-sdk README.
const TABS: Tab[] = [
  {
    id: "mcp",
    label: "MCP",
    code: `# Wire MemMesh into your agent in one command
npx @memmesh/cli install

# Then, from inside your agent — three primitives:
memory_observe({ text: "Customer prefers email over phone." })

memory_recall({ subjectId: "cust_42" })
# -> prior context, with provenance

memory_search({ query: "communication preferences", limit: 5 })`,
  },
  {
    id: "sdk",
    label: "TypeScript SDK",
    code: `npm install @thinkfleet/memory-sdk

import { ThinkFleetMemory } from '@thinkfleet/memory-sdk'

const tf = new ThinkFleetMemory({
  apiKey: 'sk-...',          // Platform Admin -> API Keys
  projectId: 'proj_...',     // Default project for all calls
})

// Seed a memory the agent should know
await tf.memory.admin.create({
  content: 'Customer prefers email over phone.',
  type: 'preference',
  scope: 'project',
})

// Semantic search across everything it has learned
const hits = await tf.memory.admin.search({
  query: 'communication preferences',
  limit: 5,
})`,
  },
];

export function CodeSample() {
  const [active, setActive] = useState(TABS[0].id);
  const tab = TABS.find((t) => t.id === active) ?? TABS[0];

  return (
    <section id="quickstart" className="border-b border-ink/10">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-24 sm:py-32 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div className="measure">
          <p className="eyebrow text-ink/45">Quickstart</p>
          <h2 className="display-lg mt-5 text-ink">Wire up memory in minutes.</h2>
          <p className="mt-5 leading-relaxed text-ink/60">
            One command to install, three primitives to use:{" "}
            <code className="font-mono text-sm text-brand-600">observe</code>,{" "}
            <code className="font-mono text-sm text-brand-600">recall</code>, and{" "}
            <code className="font-mono text-sm text-brand-600">search</code>.
          </p>

          <div className="mt-8 flex gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setActive(t.id)}
                aria-pressed={active === t.id}
                className={`font-mono text-xs uppercase tracking-wider transition-colors ${
                  active === t.id
                    ? "text-ink underline decoration-brand-500 decoration-2 underline-offset-[6px]"
                    : "text-ink/40 hover:text-ink/70"
                } px-3 py-1`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* contained code window — the one deliberately dark surface */}
        <div className="overflow-hidden rounded-lg border border-ink/15 bg-ink-900">
          <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="ml-3 font-mono text-[11px] text-white/35">
              {tab.id === "mcp" ? "agent · terminal" : "app.ts"}
            </span>
          </div>
          <pre className="overflow-x-auto px-5 py-5 text-[13px] leading-relaxed">
            <code className="font-mono text-white/80">{tab.code}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}
