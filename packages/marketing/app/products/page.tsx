import type { Metadata } from "next";
import { PageShell, DetailHero } from "../components/PageShell";
import { OfferingCard } from "../components/OfferingCard";
import { PRODUCTS, ENGINE_LAYERS } from "@/lib/content";

export const metadata: Metadata = {
  title: "Products",
  description:
    "MemMesh products — MeshKey, Team Brain, and Mesh Router — plus the engine layers: Memory, Predictions, and Behaviors.",
};

export default function ProductsPage() {
  return (
    <PageShell>
      <DetailHero
        eyebrow="Products"
        title="Memory, packaged for people, teams, and builders."
        intro="Three products for the ways memory ships — and the three engine layers they're built on. Same observe → learn → recall loop, different altitude."
      />

      <section className="border-b border-ink/10">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <p className="eyebrow text-ink/45">Packaged products</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PRODUCTS.map((p) => (
              <OfferingCard key={p.slug} offering={p} />
            ))}
          </div>

          <p className="eyebrow mt-16 text-ink/45">The engine</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ENGINE_LAYERS.map((e) => (
              <OfferingCard key={e.slug} offering={e} />
            ))}
          </div>
        </div>
      </section>
    </PageShell>
  );
}
