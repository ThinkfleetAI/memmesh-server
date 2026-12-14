import type { Metadata } from "next";
import Link from "next/link";
import { PageShell, DetailHero } from "../components/PageShell";
import { USE_CASES } from "@/lib/content";

export const metadata: Metadata = {
  title: "Use cases",
  description:
    "MemMesh by team — Engineering, Sales, Marketing, Support, Research, and Operations. One memory primitive, many jobs to be done.",
};

export default function UseCasesPage() {
  return (
    <PageShell>
      <DetailHero
        eyebrow="Use cases"
        title="One memory primitive, every team."
        intro="The same observe → learn → recall loop, pointed at the job each team actually needs done."
      />

      <section className="border-b border-ink/10">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {USE_CASES.map((u) => (
              <Link
                key={u.slug}
                href={`/use-cases/${u.slug}`}
                className="group flex flex-col rounded-xl border border-ink/10 bg-paper-50 p-6 transition-colors hover:border-brand-300"
              >
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-brand-500">{u.eyebrow}</span>
                  <span className="text-ink/25 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500">
                    →
                  </span>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold tracking-tight text-ink">
                  {u.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-ink/60">{u.body}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </PageShell>
  );
}
