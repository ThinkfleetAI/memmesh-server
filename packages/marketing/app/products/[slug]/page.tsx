import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageShell, DetailHero } from "../../components/PageShell";
import { Button } from "../../components/Button";
import { OfferingCard } from "../../components/OfferingCard";
import { ALL_OFFERINGS, OFFERING_DETAILS, SITE } from "@/lib/content";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return ALL_OFFERINGS.map((o) => ({ slug: o.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const o = ALL_OFFERINGS.find((x) => x.slug === slug);
  if (!o) return {};
  return { title: o.name, description: o.blurb };
}

export default async function OfferingPage({ params }: Params) {
  const { slug } = await params;
  const o = ALL_OFFERINGS.find((x) => x.slug === slug);
  if (!o) notFound();

  const detail = OFFERING_DETAILS[o.slug] ?? {};
  const related = ALL_OFFERINGS.filter((x) => x.kind === o.kind && x.slug !== o.slug);
  const surfaceTokens = o.surface.split("·").map((s) => s.trim()).filter(Boolean);

  return (
    <PageShell>
      <DetailHero
        eyebrow={o.kind === "engine" ? "Engine layer" : "Product"}
        title={o.headline}
        intro={o.intro}
        surface={o.surface}
      />

      {/* Outcomes — what you get */}
      {detail.outcomes && (
        <section className="border-b border-ink/10 bg-paper-100">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <p className="eyebrow text-ink/45">What you get</p>
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {detail.outcomes.map((oc, i) => (
                <div key={oc.title} className="rounded-xl border border-ink/10 bg-paper-50 p-6">
                  <span className="font-mono text-xs text-brand-500">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-3 font-display text-lg font-semibold tracking-tight text-ink">
                    {oc.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink/60">{oc.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* How it works */}
      {detail.howItWorks && (
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <div className="measure">
              <p className="eyebrow text-ink/45">How it works</p>
              <h2 className="display-md mt-4 text-ink">
                {o.kind === "engine" ? "The loop, three calls." : `How ${o.name} fits in.`}
              </h2>
            </div>
            <ol className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {detail.howItWorks.map((step, i) => (
                <li key={step.title} className="border-t-2 border-brand-200 pt-5">
                  <span className="font-mono text-xs text-ink/35">
                    STEP {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-2 font-display text-base font-semibold tracking-tight text-ink">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink/60">{step.body}</p>
                </li>
              ))}
            </ol>

            {/* The engine surface as a small flow */}
            {surfaceTokens.length > 1 && (
              <div className="mt-12 flex flex-wrap items-center gap-2 rounded-lg border border-ink/10 bg-paper-100 px-4 py-3">
                <span className="eyebrow mr-1 text-ink/40">Surface</span>
                {surfaceTokens.map((t, i) => (
                  <span key={t} className="flex items-center gap-2">
                    <code className="rounded bg-paper-50 px-2 py-1 font-mono text-xs text-brand-600 ring-1 ring-inset ring-ink/10">
                      {t}
                    </code>
                    {i < surfaceTokens.length - 1 && (
                      <span className="text-ink/25">→</span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Features */}
      <section className="border-b border-ink/10 bg-paper-100">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <p className="eyebrow text-ink/45">Features</p>
          <div className="mt-8 grid gap-x-16 gap-y-10 sm:grid-cols-2">
            {o.features.map((f) => (
              <div key={f.title} className="border-t border-ink/10 pt-6">
                <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                  {f.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink/60">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities — grouped columns */}
      {detail.capabilities && (
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <p className="eyebrow text-ink/45">Capabilities</p>
            <div className="mt-8 grid gap-10 sm:grid-cols-3">
              {detail.capabilities.map((col) => (
                <div key={col.group}>
                  <h3 className="font-display text-base font-semibold tracking-tight text-ink">
                    {col.group}
                  </h3>
                  <ul className="mt-4 space-y-2.5">
                    {col.items.map((it) => (
                      <li key={it} className="flex gap-3 text-sm leading-relaxed text-ink/70">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* FAQ — native, no JS */}
      {detail.faqs && (
        <section className="border-b border-ink/10 bg-paper-100">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <div className="grid gap-10 lg:grid-cols-[0.6fr_1.4fr]">
              <div className="measure">
                <p className="eyebrow text-ink/45">FAQ</p>
                <h2 className="display-md mt-4 text-ink">Questions, answered.</h2>
              </div>
              <div className="divide-y divide-ink/10 border-t border-ink/10">
                {detail.faqs.map((f) => (
                  <details key={f.q} className="group py-5">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
                      <span className="font-display text-base font-medium text-ink">{f.q}</span>
                      <span className="font-mono text-ink/40 transition-transform group-open:rotate-45">
                        +
                      </span>
                    </summary>
                    <p className="mt-3 text-sm leading-relaxed text-ink/60">{f.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Related offerings */}
      {related.length > 0 && (
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <p className="eyebrow text-ink/45">
              {o.kind === "engine" ? "More engine layers" : "More products"}
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {related.map((r) => (
                <OfferingCard key={r.slug} offering={r} />
              ))}
            </div>
            <p className="mt-8">
              <Link
                href="/products"
                className="text-sm font-medium text-brand-600 underline decoration-brand-500/30 underline-offset-4 hover:decoration-brand-500"
              >
                All products &amp; engine layers →
              </Link>
            </p>
          </div>
        </section>
      )}

      {/* Final CTA band */}
      <section className="bg-ink-900">
        <div className="mx-auto max-w-6xl px-6 py-20 text-center">
          <h2 className="display-md text-paper">{o.tagline}</h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-paper/60">
            {o.blurb}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Button href={`${SITE.appUrl}/sign-up`} external>
              Get started
            </Button>
            <a
              href={SITE.docsUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center justify-center rounded-md px-5 py-2.5 text-sm font-medium text-paper/80 ring-1 ring-inset ring-paper/20 transition-colors hover:text-paper hover:ring-paper/40"
            >
              Read the docs
            </a>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
