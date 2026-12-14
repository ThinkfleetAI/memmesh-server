import Link from "next/link";
import { PRODUCTS, ENGINE_LAYERS } from "@/lib/content";
import { OfferingCard } from "./OfferingCard";

/** Homepage "Products" section — packaged products, then the engine layers. */
export function ProductsGrid() {
  return (
    <section id="product" className="border-b border-ink/10">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="measure">
          <p className="eyebrow text-ink/45">Products</p>
          <h2 className="display-lg mt-5 text-ink">
            Three ways to ship a brain. One engine underneath.
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            Packaged brains for people and teams — and the raw engine layers for
            builders who want the primitives.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PRODUCTS.map((p) => (
            <OfferingCard key={p.slug} offering={p} />
          ))}
        </div>

        <div className="mt-14 flex items-center gap-4">
          <span className="eyebrow text-ink/40">The engine</span>
          <span className="h-px flex-1 bg-ink/10" />
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ENGINE_LAYERS.map((e) => (
            <OfferingCard key={e.slug} offering={e} />
          ))}
        </div>

        <div className="mt-10">
          <Link
            href="/products"
            className="text-sm font-medium text-brand-600 underline decoration-brand-500/30 underline-offset-4 hover:decoration-brand-500"
          >
            Explore all products &amp; engine layers →
          </Link>
        </div>
      </div>
    </section>
  );
}
