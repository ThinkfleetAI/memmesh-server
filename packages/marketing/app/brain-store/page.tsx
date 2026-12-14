import type { Metadata } from "next";
import Link from "next/link";
import { PageShell, DetailHero } from "../components/PageShell";
import { Button } from "../components/Button";
import { BRAIN_STORE, SITE, type Brain } from "@/lib/content";

export const metadata: Metadata = {
  title: "Brain Store — install expert brains into any AI",
  description:
    "Browse public, installable brains — domain-scoped memory a model connects to over MCP. Every answer is grounded in the brain's data and traces to a source. Publish your own and earn when others install it.",
};

/**
 * Brain Store — the marketplace of installable brains. HONESTY: only the
 * `live` brain is real and reachable today (the SEC-finance brain, with a
 * public benchmark). Everything else is a clearly-labelled preview, so the
 * catalog shows the vision without implying unavailable brains are
 * purchasable now. No fabricated prices or creator revenue.
 */

function StatusPill({ status }: { status: Brain["status"] }) {
  if (status === "live")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-500/10 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-brand-600">
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand-500" />
        Live
      </span>
    );
  if (status === "preview")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.06] px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-ink/60">
        <span className="inline-block h-1.5 w-1.5 rounded-full border border-ink/50" />
        Preview
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.05] px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-ink/45">
      Coming soon
    </span>
  );
}

function BrainCard({ brain }: { brain: Brain }) {
  const inner = (
    <article className="flex h-full flex-col rounded-xl border border-ink/10 bg-paper-50 p-6 transition-colors hover:border-brand-300">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[11px] uppercase tracking-wider text-ink/40">
          {brain.domain}
        </span>
        <StatusPill status={brain.status} />
      </div>

      <h3 className="mt-4 font-display text-lg font-semibold tracking-tight text-ink">
        {brain.name}
      </h3>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-ink/60">
        {brain.blurb}
      </p>

      <div className="mt-5 border-t border-ink/10 pt-4">
        <p className="font-mono text-[11px] uppercase tracking-wider text-ink/40">
          Grounded in
        </p>
        <p className="mt-1 text-sm text-ink/70">{brain.grounding}</p>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm font-medium text-ink/80">
          {brain.price ?? " "}
        </span>
        {brain.status === "live" ? (
          <span className="text-sm font-medium text-brand-600">Install &rarr;</span>
        ) : brain.status === "preview" ? (
          <span className="text-sm font-medium text-brand-600">
            Reproduce it &rarr;
          </span>
        ) : (
          <span className="text-sm text-ink/35">Notify me</span>
        )}
      </div>
    </article>
  );

  // Live brains link to their reproducible proof; previews are non-interactive.
  return brain.proofHref ? (
    <a
      href={brain.proofHref}
      target="_blank"
      rel="noreferrer noopener"
      className="group block"
    >
      {inner}
    </a>
  ) : (
    <div className="group block opacity-95">{inner}</div>
  );
}

export default function BrainStorePage() {
  const { eyebrow, headline, intro, brains } = BRAIN_STORE;
  const live = brains.filter((b) => b.status === "live");
  const preview = brains.filter((b) => b.status === "preview");
  const soon = brains.filter((b) => b.status === "soon");

  return (
    <PageShell>
      <DetailHero eyebrow={eyebrow} title={headline} intro={intro} />

      {/* How a brain differs from a custom GPT — the trust anchor */}
      <section className="border-b border-ink/10 bg-paper-100">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-14 sm:grid-cols-3">
          {[
            {
              t: "Grounded, not guessed",
              b: "Every answer is retrieved from the brain's data, and only that data — traceable to a source.",
            },
            {
              t: "Installs over MCP",
              b: "Connect any model — Claude Code, Cursor, ChatGPT, your own app — in one command.",
            },
            {
              t: "Cheaper than a bigger model",
              b: "A small local model with the right brain matches a frontier one — at a fraction of the cost.",
            },
          ].map((x) => (
            <div key={x.t}>
              <h3 className="font-display text-base font-semibold tracking-tight text-ink">
                {x.t}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink/60">{x.b}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Catalog */}
      <section className="border-b border-ink/10">
        <div className="mx-auto max-w-6xl px-6 py-20">
          {live.length > 0 && (
            <>
              <div className="flex items-center gap-4">
                <p className="eyebrow text-ink/45">Available now</p>
                <span className="h-px flex-1 bg-ink/10" />
              </div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {live.map((b) => (
                  <BrainCard key={b.slug} brain={b} />
                ))}
              </div>
            </>
          )}

          {preview.length > 0 && (
            <>
              <div className={`${live.length > 0 ? "mt-16 " : ""}flex items-center gap-4`}>
                <p className="eyebrow text-ink/45">Available to try</p>
                <span className="h-px flex-1 bg-ink/10" />
              </div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {preview.map((b) => (
                  <BrainCard key={b.slug} brain={b} />
                ))}
              </div>
            </>
          )}

          <div className="mt-16 flex items-center gap-4">
            <p className="eyebrow text-ink/45">In the works</p>
            <span className="h-px flex-1 bg-ink/10" />
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {soon.map((b) => (
              <BrainCard key={b.slug} brain={b} />
            ))}
          </div>

          <p className="mt-8 font-mono text-xs leading-relaxed text-ink/40">
            Honest status: no brain here is a fully-populated, purchasable
            product yet. <span className="text-ink/60">Preview</span> brains are
            reproducible benchmarks on a specific dataset — not full domain
            coverage or forecasting. A brain is only marked{" "}
            <span className="text-brand-600">Live</span> once its data and
            procedures are complete.
          </p>
        </div>
      </section>

      {/* Creator CTA */}
      <section className="border-b border-ink/10 bg-paper-100">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
            <div className="measure">
              <p className="eyebrow text-ink/45">For domain experts</p>
              <h2 className="display-lg mt-5 text-ink">
                Package what you know. Earn when it&apos;s installed.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-ink/60">
                Twenty years in a field is expertise no model holds. Publish it
                as a brain over the Mesh Router — grounded, governed, and
                installable by any model — and earn recurring revenue every time
                someone connects to it.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button
                  href={`${SITE.contactUrl}?subject=Publish%20a%20brain`}
                  external
                >
                  Become a brain creator
                </Button>
                <Button href="/products/mesh-router" variant="ghost">
                  How the Mesh Router works
                </Button>
              </div>
            </div>

            <ul className="border-t border-ink/10">
              {[
                {
                  t: "You own the brain",
                  b: "Your data, your scope, your provenance. Publish, price, and update it on your terms.",
                },
                {
                  t: "Any model can install it",
                  b: "One endpoint over MCP reaches every model your customers already use.",
                },
                {
                  t: "Recurring payouts",
                  b: "Per-install and subscription billing, with payouts routed to you.",
                },
              ].map((x) => (
                <li
                  key={x.t}
                  className="grid gap-1.5 border-b border-ink/10 py-6 sm:grid-cols-[0.5fr_1fr] sm:gap-8"
                >
                  <h3 className="font-display text-base font-semibold tracking-tight text-ink">
                    {x.t}
                  </h3>
                  <p className="text-sm leading-relaxed text-ink/60">{x.b}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-12">
          <p className="text-lg text-ink/70">
            One endpoint, every brain a key can reach.
          </p>
          <Link
            href="/benchmarks"
            className="text-sm font-medium text-brand-600 underline decoration-brand-500/30 underline-offset-4 hover:decoration-brand-500"
          >
            See how brains are measured &rarr;
          </Link>
        </div>
      </section>
    </PageShell>
  );
}
