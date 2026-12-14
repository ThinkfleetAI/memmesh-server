import type { Metadata } from "next";
import { Nav } from "../components/Nav";
import { Footer } from "../components/Footer";
import { PricingTable } from "../components/PricingTable";

export const metadata: Metadata = {
  title: "Pricing — MemMesh",
  description:
    "Five tiers for MemMesh: Free, Starter, Growth, Scale, and Enterprise. Scale on subjects, predictions, and events.",
};

const FAQ: { q: string; a: string }[] = [
  {
    q: "How does billing scale?",
    a: "Three dimensions, each with a role. Subjects are the headline ladder — a stock limit on active canonical entities in the memory graph. Predictions are the value meter, bundled per tier with overage on Growth and Scale. Events are generous fair-use that hard-stop with an upgrade prompt rather than an automatic bill.",
  },
  {
    q: "What is a subject?",
    a: "A subject is one active canonical entity in the memory graph. It's the single number most buyers reason about, and it gates upward through the tiers.",
  },
  {
    q: "Is there a yearly option?",
    a: "Yes. Yearly is 10x monthly — two months free — on every paid plan. Metered allowances still reset monthly.",
  },
  {
    q: "What about regulated verticals?",
    a: "Health and finance estimators are higher-tier entitlements, not standalone add-ons: one vertical is included on Pro, and both on Enterprise.",
  },
];

export default function PricingPage() {
  return (
    <>
      <Nav />
      <main>
        <section className="border-b border-ink/10">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <p className="eyebrow text-ink/45">Pricing</p>
            <h1 className="display-lg mt-5 max-w-3xl text-ink">
              Pricing that scales with what you remember.
            </h1>
            <p className="measure mt-5 text-lg leading-relaxed text-ink/60">
              Start free. Upgrade as your agent learns more subjects, makes more
              predictions, and ingests more events.
            </p>
          </div>
        </section>

        <section className="border-b border-ink/10 py-20">
          <div className="mx-auto max-w-6xl px-6">
            <PricingTable />
            <p className="mt-8 font-mono text-xs text-ink/40">
              {/* Mirrors docs/memory-plan-spec.md. Live plan data is served by
                  GET /v1/memory-billing/plans on the engine; wire it up here to
                  replace these static cards. */}
              Reference pricing from the MemMesh plan spec. Events are fair-use
              (no overage); only predictions overage, and only on Growth &amp;
              Pro.
            </p>
          </div>
        </section>

        <section className="py-20">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="display-md text-ink">Frequently asked</h2>
            <dl className="mt-10 border-t border-ink/10">
              {FAQ.map((item) => (
                <div
                  key={item.q}
                  className="grid gap-2 border-b border-ink/10 py-7 sm:grid-cols-[0.6fr_1.4fr] sm:gap-10"
                >
                  <dt className="font-display font-semibold tracking-tight text-ink">
                    {item.q}
                  </dt>
                  <dd className="text-sm leading-relaxed text-ink/60">
                    {item.a}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
