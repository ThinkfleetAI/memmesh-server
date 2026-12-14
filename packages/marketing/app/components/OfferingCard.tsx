import Link from "next/link";
import type { Offering } from "@/lib/content";

/** Card for a product or engine-layer offering. Used on the homepage grid,
 *  the /products index, and cross-links. */
export function OfferingCard({ offering }: { offering: Offering }) {
  return (
    <Link
      href={`/products/${offering.slug}`}
      className="group flex flex-col rounded-xl border border-ink/10 bg-paper-50 p-6 transition-colors hover:border-brand-300 hover:bg-paper-100"
    >
      <div className="flex items-center justify-between">
        <span className="eyebrow text-brand-500">
          {offering.kind === "engine" ? "Engine" : "Product"}
        </span>
        <span className="text-ink/25 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500">
          →
        </span>
      </div>
      <h3 className="mt-4 font-display text-xl font-semibold tracking-tight text-ink">
        {offering.name}
      </h3>
      <p className="mt-1 text-sm font-medium text-brand-600">{offering.tagline}</p>
      <p className="mt-3 flex-1 text-sm leading-relaxed text-ink/60">
        {offering.blurb}
      </p>
      <p className="mt-4 font-mono text-[11px] text-ink/40">{offering.surface}</p>
    </Link>
  );
}
