/**
 * Restrained credibility band — mono labels, hairline dividers, no metrics.
 *
 * These are honest capability statements (launch-kit §9), NOT fabricated
 * traction numbers. Swap in real numbers (stars, installs, design partners)
 * only once each is true.
 */
const ITEMS: { stat: string; label: string }[] = [
  { stat: "One command", label: "to install into Claude Code" },
  { stat: "MCP + SDK", label: "drop-in for any agent" },
  { stat: "Hosted or local", label: "run it your way — private by default" },
  { stat: "GDPR", label: "export & erasure built in" },
];

export function ProofStrip() {
  return (
    <section className="border-b border-ink/10">
      <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-y divide-ink/10 px-6 md:grid-cols-4 md:divide-y-0">
        {ITEMS.map((it) => (
          <div key={it.label} className="px-5 py-9 first:pl-0 md:px-7">
            <div className="font-display text-xl font-semibold tracking-tight text-ink">
              {it.stat}
            </div>
            <div className="mt-1.5 text-sm text-ink/55">{it.label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
