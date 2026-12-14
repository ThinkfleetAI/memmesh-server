import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageShell, DetailHero } from "../../components/PageShell";
import { Button } from "../../components/Button";
import { SOLUTIONS, SITE } from "@/lib/content";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return SOLUTIONS.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const s = SOLUTIONS.find((x) => x.slug === slug);
  if (!s) return {};
  return { title: s.name, description: s.blurb };
}

export default async function SolutionPage({ params }: Params) {
  const { slug } = await params;
  const s = SOLUTIONS.find((x) => x.slug === slug);
  if (!s) notFound();

  return (
    <PageShell>
      <DetailHero eyebrow={s.name} title={s.headline} intro={s.intro} />

      <section className="border-b border-ink/10">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <ul className="border-t border-ink/10">
            {s.points.map((p, i) => (
              <li
                key={p.title}
                className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-b border-ink/10 py-7"
              >
                <span className="pt-1 font-mono text-xs text-ink/35">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                    {p.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink/60">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-12 flex flex-wrap items-center gap-4">
            <Button href={`${SITE.contactUrl}?subject=MemMesh%20${encodeURIComponent(s.name)}`} external>
              Talk to us
            </Button>
            <Link
              href="/solutions"
              className="text-sm font-medium text-brand-600 underline decoration-brand-500/30 underline-offset-4 hover:decoration-brand-500"
            >
              All solutions →
            </Link>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
