import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageShell, DetailHero } from "../../components/PageShell";
import { Button } from "../../components/Button";
import { USE_CASES, SITE } from "@/lib/content";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return USE_CASES.map((u) => ({ slug: u.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const u = USE_CASES.find((x) => x.slug === slug);
  if (!u) return {};
  return { title: `${u.title} — Use case`, description: u.body };
}

export default async function UseCasePage({ params }: Params) {
  const { slug } = await params;
  const u = USE_CASES.find((x) => x.slug === slug);
  if (!u) notFound();

  return (
    <PageShell>
      <DetailHero eyebrow={u.eyebrow} title={u.headline} intro={u.body} />

      <section className="border-b border-ink/10">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <div className="grid gap-x-16 gap-y-10 sm:grid-cols-3">
            {u.points.map((p) => (
              <div key={p.title} className="border-t border-ink/10 pt-6">
                <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                  {p.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink/60">{p.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-14 flex flex-wrap items-center gap-4">
            <Button href={`${SITE.appUrl}/sign-up`} external>
              Get started
            </Button>
            <Link
              href="/use-cases"
              className="text-sm font-medium text-brand-600 underline decoration-brand-500/30 underline-offset-4 hover:decoration-brand-500"
            >
              All use cases →
            </Link>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
