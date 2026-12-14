import Link from "next/link";
import { Button } from "./Button";
import { MemoryLattice } from "./MemoryLattice";
import { SITE } from "@/lib/content";

export function Hero() {
  return (
    <section className="relative border-b border-ink/10">
      <div className="mx-auto grid max-w-6xl items-center gap-16 px-6 py-24 lg:grid-cols-[1.05fr_0.95fr] lg:py-32">
        {/* Left — editorial column */}
        <div>
          <Link
            href="/brain-store"
            className="group inline-flex items-center gap-2 rounded-full border border-ink/15 bg-paper-50 py-1 pl-1.5 pr-3 text-sm text-ink/70 transition-colors hover:border-brand-300 hover:text-ink"
          >
            <span className="rounded-full bg-brand-500/10 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-brand-600">
              New
            </span>
            Brain Store — browse public brains
            <span className="text-ink/35 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500">
              →
            </span>
          </Link>

          <p className="eyebrow mt-6 text-ink/45">Expertise your AI can install</p>

          <h1 className="display-xl mt-6 text-ink">
            Give any AI
            <br />
            an <span className="text-brand-600">expert brain.</span>
          </h1>

          <p className="measure mt-7 text-lg leading-relaxed text-ink/65">
            A brain is a domain-scoped memory — grounded facts plus the reasoning
            to use them. Connect it to Claude Code, Cursor, or your own app over
            MCP, and every answer traces to a source. It remembers across
            sessions, forecasts what&apos;s next, and a local model with the right
            brain matches a frontier one — at a fraction of the cost.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-6">
            <Button
              href={`${SITE.appUrl}/sign-up`}
              external
            >
              Get started
            </Button>
            <Button href={SITE.docsUrl} variant="ghost" external>
              Read the docs
            </Button>
          </div>

          <p className="mt-10 font-mono text-xs text-ink/40">
            Open SDKs · Patent-pending · Hosted or on-device
          </p>
        </div>

        {/* Right — product diagram */}
        <div className="relative">
          <MemoryLattice className="w-full" />
          <p className="mt-2 text-right font-mono text-[11px] text-ink/35">
            recall edges in ink · predicted next events in purple
          </p>
        </div>
      </div>
    </section>
  );
}
