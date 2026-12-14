import { Check } from "lucide-react";
import { TIERS, COMPARISON } from "@/lib/content";
import { Button } from "./Button";

// Editorial-light pricing comparison: tiers as columns, features as rows.
// The highlighted tier (Growth) gets a faint brand wash down the column.

function Cell({ value }: { value: string | boolean }) {
  if (value === true) {
    return (
      <span className="inline-flex items-center justify-center">
        <Check className="size-4 text-brand-500" strokeWidth={2.5} />
        <span className="sr-only">Included</span>
      </span>
    );
  }
  if (value === false) {
    return <span className="text-ink/25">—</span>;
  }
  return <span className="font-mono text-[13px] text-ink/80">{value}</span>;
}

export function PricingTable() {
  const cols = TIERS.length; // 5

  return (
    <div className="overflow-x-auto">
      <div
        className="min-w-[940px]"
        style={{
          // label column + one column per tier
          display: "grid",
          gridTemplateColumns: `minmax(190px,1.6fr) repeat(${cols}, minmax(140px,1fr))`,
        }}
      >
        {/* ── Header row: tier name / price / CTA ── */}
        <div className="border-b border-ink/10" />
        {TIERS.map((t) => (
          <div
            key={t.code}
            className={`border-b border-ink/10 px-5 pb-6 pt-7 ${
              t.highlight ? "bg-brand-50/70" : ""
            }`}
          >
            {t.highlight && (
              <p className="eyebrow mb-2 text-brand-600">Most popular</p>
            )}
            <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
              {t.name}
            </h3>
            <p className="mt-1 flex items-baseline gap-1">
              <span className="font-display text-2xl font-semibold tracking-tight text-ink">
                {t.price}
              </span>
              {t.interval && (
                <span className="font-mono text-xs text-ink/45">
                  {t.interval}
                </span>
              )}
            </p>
            <div className="mt-4">
              <Button
                href={t.href}
                external
                variant={t.highlight ? "primary" : "secondary"}
                className="w-full"
              >
                {t.cta}
              </Button>
            </div>
          </div>
        ))}

        {/* ── Feature rows ── */}
        {COMPARISON.map((row) => (
          <div key={row.label} className="contents">
            <div className="flex items-center border-b border-ink/[0.07] px-1 py-4 text-sm text-ink/70">
              {row.label}
            </div>
            {row.values.map((v, i) => (
              <div
                key={i}
                className={`flex items-center justify-center border-b border-ink/[0.07] px-4 py-4 text-center ${
                  TIERS[i]?.highlight ? "bg-brand-50/70" : ""
                }`}
              >
                <Cell value={v} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
