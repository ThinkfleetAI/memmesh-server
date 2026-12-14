import { SITE, TIERS } from "@/lib/content";

/**
 * Structured data (schema.org JSON-LD). Machine-readable "what MemMesh is" —
 * disproportionately important for AI answer engines and Google rich results.
 * Rendered site-wide from the root layout.
 */
export function JsonLd() {
  const base = "https://memmesh.ai";

  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE.name,
    url: base,
    logo: `${base}/logo.png`,
    description: SITE.oneLiner,
    sameAs: [SITE.githubUrl, "https://thinkfleet.ai"],
  };

  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    url: base,
  };

  // AggregateOffer spanning the free → highest paid tier (skip the custom one).
  const prices = TIERS.map((t) => Number(t.price.replace(/[^0-9.]/g, ""))).filter(
    (n) => !Number.isNaN(n),
  );
  const softwareApplication = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE.name,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Any",
    description: SITE.oneLiner,
    url: base,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "USD",
      lowPrice: String(Math.min(...prices)),
      highPrice: String(Math.max(...prices)),
      offerCount: String(TIERS.length),
    },
  };

  const graph = [organization, website, softwareApplication];

  return (
    <script
      type="application/ld+json"
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph) }}
    />
  );
}
