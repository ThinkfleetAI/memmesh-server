import { USE_CASES } from "@/lib/content";

export function UseCases() {
  return (
    <section id="use-cases" className="border-b border-ink/10">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div className="measure">
            <p className="eyebrow text-ink/45">Use cases</p>
            <h2 className="display-lg mt-5 text-ink">
              One brain primitive, every team.
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-ink/60">
              The same observe-learn-recall loop, shaped into a brain for the way
              each team works.
            </p>
          </div>

          <ul className="border-t border-ink/10">
            {USE_CASES.map((u, i) => (
              <li
                key={u.title}
                className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-b border-ink/10 py-7"
              >
                <span className="font-mono text-xs text-ink/35 pt-1">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                    {u.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink/60">
                    {u.body}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
