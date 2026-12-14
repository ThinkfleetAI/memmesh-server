import Link from "next/link";
import { SOLUTIONS } from "@/lib/content";

/** Homepage "Solutions" section — by industry vertical. */
export function SolutionsStrip() {
  return (
    <section id="solutions" className="border-b border-ink/10 bg-paper-100">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="measure">
          <p className="eyebrow text-ink/45">Solutions</p>
          <h2 className="display-lg mt-5 text-ink">Expert brains for the industries that lean on them.</h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            The same grounded recall-and-prediction, tuned into a domain brain
            for the industries that need it most.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {SOLUTIONS.map((s) => (
            <Link
              key={s.slug}
              href={`/solutions/${s.slug}`}
              className="group flex flex-col rounded-xl border border-ink/10 bg-paper-50 p-6 transition-colors hover:border-brand-300"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                  {s.name}
                </h3>
                <span className="text-ink/25 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500">
                  →
                </span>
              </div>
              <p className="mt-1 text-sm font-medium text-brand-600">{s.tagline}</p>
              <p className="mt-3 text-sm leading-relaxed text-ink/60">{s.blurb}</p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
