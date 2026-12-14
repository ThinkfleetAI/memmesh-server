import { Nav } from "../components/Nav";
import { Footer } from "../components/Footer";

/**
 * Shared shell for legal stub pages. These are scaffolds that mirror the
 * section structure of the repo's source-of-truth documents:
 *   - PRIVACY_POLICY.md
 *   - TERMS_OF_USE.md
 *   - SECURITY.md
 *
 * TODO: render the full legal text here (e.g. read the .md at build time or
 * paste the canonical copy). Do not ship placeholder legal text to production.
 */
export function LegalPage({
  title,
  source,
  updated,
  sections,
}: {
  title: string;
  source: string;
  updated: string;
  sections: string[];
}) {
  return (
    <>
      <Nav />
      <main>
        <div className="mx-auto max-w-3xl px-6 py-24">
          <h1 className="display-md text-ink">{title}</h1>
          <p className="mt-3 font-mono text-xs text-ink/45">
            Last updated: {updated}
          </p>

          <div className="mt-8 rounded-lg border border-ink/10 bg-paper-100 p-5 text-sm leading-relaxed text-ink/65">
            {/* TODO: replace this scaffold with the full canonical legal text from the source .md before launch. */}
            This is a scaffold. The authoritative document lives at{" "}
            <code className="font-mono text-brand-600">{source}</code> in the
            MemMesh repository. The full text should be rendered here before
            launch.
          </div>

          <h2 className="eyebrow mt-12 text-ink/45">In this document</h2>
          <ol className="mt-5 list-decimal space-y-2 pl-5 text-ink/70 marker:font-mono marker:text-ink/35">
            {sections.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      </main>
      <Footer />
    </>
  );
}
