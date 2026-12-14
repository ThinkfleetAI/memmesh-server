import Link from "next/link";
import { Logo } from "./Logo";
import { FOOTER_NAV, SITE } from "@/lib/content";

export function Footer() {
  return (
    <footer className="border-t border-ink/10 bg-paper">
      <div className="mx-auto max-w-6xl px-6 py-20">
        <div className="grid gap-12 lg:grid-cols-[1.6fr_repeat(4,1fr)]">
          <div>
            <Logo variant="glyph" />
            <p className="measure mt-5 text-sm leading-relaxed text-ink/55">
              A persistent memory layer for AI agents — hosted or on-device —
              that remembers across sessions and forecasts what comes next.
            </p>
            <a
              href={SITE.githubUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-6 inline-flex text-sm text-ink/55 underline decoration-ink/15 underline-offset-4 transition-colors hover:text-ink hover:decoration-brand-500"
            >
              View on GitHub
            </a>
          </div>

          {FOOTER_NAV.map((col) => (
            <div key={col.title}>
              <h3 className="eyebrow text-ink/40">{col.title}</h3>
              <ul className="mt-5 space-y-3">
                {col.links.map((l) => {
                  const external =
                    l.href.startsWith("http") || l.href.startsWith("mailto");
                  return (
                    <li key={l.label}>
                      {external ? (
                        <a
                          href={l.href}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="text-sm text-ink/60 transition-colors hover:text-ink"
                        >
                          {l.label}
                        </a>
                      ) : (
                        <Link
                          href={l.href}
                          className="text-sm text-ink/60 transition-colors hover:text-ink"
                        >
                          {l.label}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 flex flex-col items-start justify-between gap-3 border-t border-ink/10 pt-8 text-xs text-ink/45 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Thinkfleet AI, LLC. MemMesh is a product of Thinkfleet AI, LLC.</p>
          <p className="font-mono">Open source · Patent-pending · Private by default</p>
        </div>
      </div>
    </footer>
  );
}
