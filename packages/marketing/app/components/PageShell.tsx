import { Nav } from "./Nav";
import { Footer } from "./Footer";

/** Standard chrome for every non-home page: sticky nav + footer. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Nav />
      <main>{children}</main>
      <Footer />
    </>
  );
}

/** Editorial page header used across products / solutions / use-cases / blog. */
export function DetailHero({
  eyebrow,
  title,
  intro,
  surface,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  surface?: string;
}) {
  return (
    <section className="border-b border-ink/10">
      <div className="mx-auto max-w-6xl px-6 py-20 sm:py-28">
        <div className="measure">
          <p className="eyebrow text-ink/45">{eyebrow}</p>
          <h1 className="display-xl mt-5 text-ink">{title}</h1>
          <p className="mt-6 text-lg leading-relaxed text-ink/60">{intro}</p>
          {surface && (
            <p className="mt-6 inline-block rounded-md bg-ink/[0.04] px-3 py-1.5 font-mono text-xs text-ink/55">
              {surface}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
