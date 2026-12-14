import { Button } from "./Button";
import { TIERS } from "@/lib/content";

/** Compact 3-up teaser of the most common tiers; full table lives at /pricing. */
const FEATURED = TIERS.filter((t) =>
  ["memory-free", "memory-growth", "memory-enterprise"].includes(t.code)
);

export function PricingTeaser() {
  return (
    <section id="pricing" className="border-b border-ink/10 bg-paper-100">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="measure">
          <p className="eyebrow text-ink/45">Pricing</p>
          <h2 className="display-lg mt-5 text-ink">
            Start free. Scale on what you remember.
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            Subjects are the headline ladder, predictions are the value meter,
            and events are generous fair-use. Yearly is two months free.
          </p>
        </div>

        <div className="mt-16 grid divide-ink/10 border border-ink/10 bg-paper md:grid-cols-3 md:divide-x">
          {FEATURED.map((t) => (
            <article
              key={t.code}
              className="flex flex-col border-b border-ink/10 p-8 last:border-b-0 md:border-b-0"
            >
              <div className="flex items-baseline justify-between">
                <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                  {t.name}
                </h3>
                {t.highlight && (
                  <span className="font-mono text-[11px] uppercase tracking-wider text-brand-600">
                    Popular
                  </span>
                )}
              </div>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="font-display text-3xl font-semibold tracking-tight text-ink">
                  {t.price}
                </span>
                {t.interval && (
                  <span className="text-sm text-ink/45">{t.interval}</span>
                )}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink/55">{t.blurb}</p>
            </article>
          ))}
        </div>

        <div className="mt-10">
          <Button href="/pricing" variant="ghost">
            See full pricing
          </Button>
        </div>
      </div>
    </section>
  );
}
