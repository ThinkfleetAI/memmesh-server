import type { Metadata } from "next";
import Link from "next/link";
import { PageShell, DetailHero } from "../components/PageShell";
import { SOLUTIONS } from "@/lib/content";

export const metadata: Metadata = {
  title: "Solutions",
  description:
    "MemMesh by industry — Finance, Healthcare, Commerce, and Customer Support. Recall plus calibrated prediction, tuned per vertical.",
};

export default function SolutionsPage() {
  return (
    <PageShell>
      <DetailHero
        eyebrow="Solutions"
        title="Where memory pays off."
        intro="The same recall-plus-prediction engine, shaped for the industries that feel forgetting most acutely."
      />

      <section className="border-b border-ink/10">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <div className="grid gap-4 sm:grid-cols-2">
            {SOLUTIONS.map((s) => (
              <Link
                key={s.slug}
                href={`/solutions/${s.slug}`}
                className="group flex flex-col rounded-xl border border-ink/10 bg-paper-50 p-6 transition-colors hover:border-brand-300"
              >
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-brand-500">
                    {s.status === "estimator" ? "Vertical estimator" : "Design partner"}
                  </span>
                  <span className="text-ink/25 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500">
                    →
                  </span>
                </div>
                <h3 className="mt-4 font-display text-xl font-semibold tracking-tight text-ink">
                  {s.name}
                </h3>
                <p className="mt-1 text-sm font-medium text-brand-600">{s.tagline}</p>
                <p className="mt-3 text-sm leading-relaxed text-ink/60">{s.blurb}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </PageShell>
  );
}
