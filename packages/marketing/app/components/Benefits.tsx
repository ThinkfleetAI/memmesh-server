import { BENEFITS, type Benefit } from "@/lib/content";
import {
  CompressDiagram,
  ForesightDiagram,
  ScopeDiagram,
} from "./BenefitDiagrams";

const DIAGRAMS: Record<Benefit["icon"], React.ReactNode> = {
  compress: <CompressDiagram className="w-full max-w-md" />,
  graph: <ForesightDiagram className="w-full max-w-md" />,
  shield: <ScopeDiagram className="w-full max-w-md" />,
};

export function Benefits() {
  return (
    <section id="product" className="border-b border-ink/10">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="measure">
          <p className="eyebrow text-ink/45">Inside a brain</p>
          <h2 className="display-lg mt-5 text-ink">
            What makes a brain more than a custom GPT.
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            A prompt-stuffed custom GPT forgets between sessions, guesses when
            it&apos;s unsure, and can&apos;t show its work. A MemMesh brain
            remembers what matters, forecasts what happens next, and traces every
            claim to a source.
          </p>
        </div>

        <div className="mt-20 flex flex-col gap-20">
          {BENEFITS.map((b, i) => (
            <article
              key={b.title}
              className={`grid items-center gap-10 md:grid-cols-2 md:gap-16 ${
                i % 2 === 1 ? "md:[&>figure]:order-first" : ""
              }`}
            >
              <div>
                <div className="font-mono text-xs text-brand-600">
                  {String(i + 1).padStart(2, "0")}
                </div>
                <h3 className="display-md mt-3 text-ink">{b.title}</h3>
                <p className="measure mt-4 leading-relaxed text-ink/65">
                  {b.body}
                </p>
              </div>
              <figure className="flex justify-center rounded-lg border border-ink/10 bg-paper-100 p-8">
                {DIAGRAMS[b.icon]}
              </figure>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
