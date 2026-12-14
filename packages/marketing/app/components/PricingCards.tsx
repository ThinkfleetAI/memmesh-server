import { Check } from "lucide-react";
import { Button } from "./Button";
import { TIERS, type Tier } from "@/lib/content";

function Card({ tier }: { tier: Tier }) {
  const external = tier.href.startsWith("http") || tier.href.startsWith("mailto");
  return (
    <article
      className={`flex flex-col rounded-lg border bg-paper p-7 ${
        tier.highlight ? "border-brand-400" : "border-ink/10"
      }`}
    >
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
          {tier.name}
        </h3>
        {tier.highlight && (
          <span className="font-mono text-[11px] uppercase tracking-wider text-brand-600">
            Popular
          </span>
        )}
      </div>
      <p className="mt-1.5 text-sm text-ink/55">{tier.blurb}</p>

      <div className="mt-5 flex items-baseline gap-1">
        <span className="font-display text-3xl font-semibold tracking-tight text-ink">
          {tier.price}
        </span>
        {tier.interval && (
          <span className="text-sm text-ink/45">{tier.interval}</span>
        )}
      </div>

      <ul className="mt-6 flex-1 space-y-2.5 text-sm">
        {tier.features.map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-ink/70">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" strokeWidth={1.75} />
            <span>{f}</span>
          </li>
        ))}
      </ul>

      <Button
        href={tier.href}
        external={external}
        variant={tier.highlight ? "primary" : "secondary"}
        className="mt-8 w-full"
      >
        {tier.cta}
      </Button>
    </article>
  );
}

export function PricingCards() {
  return (
    <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-5">
      {TIERS.map((t) => (
        <Card key={t.code} tier={t} />
      ))}
    </div>
  );
}
