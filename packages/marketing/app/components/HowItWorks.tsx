import { STEPS } from "@/lib/content";

export function HowItWorks() {
  return (
    <section id="how-it-works" className="border-b border-ink/10 bg-paper-100">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="measure">
          <p className="eyebrow text-ink/45">How it works</p>
          <h2 className="display-lg mt-5 text-ink">Observe, learn, recall.</h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            It&apos;s how a brain learns — the same loop at every scope, from your
            personal brain to an org&apos;s. Feed it raw text; the engine does the
            rest.
          </p>
        </div>

        <ol className="relative mt-20 grid gap-12 md:grid-cols-3 md:gap-0">
          {/* connecting hairline across the row */}
          <div
            aria-hidden
            className="absolute left-0 right-0 top-3 hidden h-px bg-ink/15 md:block"
          />
          {STEPS.map((s) => (
            <li key={s.step} className="relative md:pr-12">
              <div className="flex items-center gap-3">
                <span className="relative z-10 inline-block h-2.5 w-2.5 rounded-full bg-brand-500 ring-4 ring-paper-100" />
                <span className="font-mono text-xs text-ink/45">
                  STEP {s.step}
                </span>
              </div>
              <h3 className="font-display mt-6 text-xl font-semibold tracking-tight text-ink">
                {s.title}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-ink/60">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
