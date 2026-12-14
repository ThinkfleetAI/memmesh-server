"use client";

import { useState } from "react";

import type { Sdk } from "@/lib/content";

// Language-tabbed quickstart. Reuses the dark code-window chrome from
// CodeSample.tsx — the one deliberately dark surface on the site — and adds an
// install line above each snippet. Client component (tab state).

export function DevQuickstart({ sdks }: { sdks: Sdk[] }) {
  const usable = sdks.filter((s) => s.status !== "soon");
  const [active, setActive] = useState(usable[0]?.lang ?? sdks[0].lang);
  const sdk = sdks.find((s) => s.lang === active) ?? sdks[0];

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-1">
        {sdks.map((s) => (
          <button
            key={s.lang}
            onClick={() => setActive(s.lang)}
            aria-pressed={active === s.lang}
            className={`px-3 py-1 font-mono text-xs uppercase tracking-wider transition-colors ${
              active === s.lang
                ? "text-ink underline decoration-brand-500 decoration-2 underline-offset-[6px]"
                : "text-ink/40 hover:text-ink/70"
            }`}
          >
            {s.lang}
          </button>
        ))}
      </div>

      {/* install line */}
      <div className="mb-3 flex items-center gap-2 rounded-md border border-ink/15 bg-paper-100 px-4 py-2.5">
        <span className="select-none font-mono text-xs text-ink/35">$</span>
        <code className="font-mono text-[13px] text-ink/80">{sdk.install}</code>
      </div>

      {/* code window */}
      <div className="overflow-hidden rounded-lg border border-ink/15 bg-ink-900">
        <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="ml-3 font-mono text-[11px] text-white/35">
            {sdk.lang.toLowerCase()} · quickstart
          </span>
        </div>
        <pre className="overflow-x-auto px-5 py-5 text-[13px] leading-relaxed">
          <code className="font-mono text-white/80">{sdk.quickstart}</code>
        </pre>
      </div>
    </div>
  );
}
