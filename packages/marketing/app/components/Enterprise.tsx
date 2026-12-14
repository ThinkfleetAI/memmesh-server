import { Button } from "./Button";
import { SITE } from "@/lib/content";

/**
 * Enterprise / compliance. Claims are scoped to what the repo actually ships:
 * the compliance entitlement (export / audit / hard-delete) from
 * memory-plan-spec.md and the GDPR export/erasure proof point from the launch
 * kit. We use hedged "SOC 2-aligned" language and do NOT assert any
 * certification that isn't real (launch-kit §9 lists SOC 2 as a future rung).
 */
const ITEMS: { title: string; body: string }[] = [
  {
    title: "Governance by scope",
    body: "Memories are scoped to user, team, or org, with provenance on every claim — so you can answer who knew what, and why.",
  },
  {
    title: "Portability",
    body: "Full GDPR-style export. Your memory is yours; take it with you at any time.",
  },
  {
    title: "Auditability",
    body: "Audit trail with configurable retention — up to seven years on Enterprise — plus right-to-erasure on compliance tiers.",
  },
  {
    title: "Deployment control",
    body: "Run it your way — hosted, in your VPC, or fully on-device. Private by default, with data-residency options for teams that need data to stay put.",
  },
];

export function Enterprise() {
  return (
    <section id="enterprise" className="border-b border-ink/10">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
          <div className="measure">
            <p className="eyebrow text-ink/45">Enterprise &amp; compliance</p>
            <h2 className="display-lg mt-5 text-ink">
              Governed by design, not as an afterthought.
            </h2>
            <p className="mt-5 leading-relaxed text-ink/65">
              MemMesh ships the controls regulated teams ask for: scoped access,
              data portability, audit trails, and right-to-erasure. On Growth and
              up, the compliance toolkit — export, audit, hard-delete — is on by
              default.
            </p>
            <p className="mt-4 font-mono text-xs text-ink/40">
              {/* TODO: state formal certifications (SOC 2 Type II, HIPAA BAA) only once obtained. */}
              SOC 2-aligned describes our controls and roadmap, not a completed
              certification.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-6">
              <Button
                href={`${SITE.contactUrl}?subject=MemMesh%20Enterprise`}
                external
              >
                Talk to us
              </Button>
              <Button href="/pricing" variant="ghost">
                Compare plans
              </Button>
            </div>
          </div>

          <ul className="border-t border-ink/10">
            {ITEMS.map((it) => (
              <li
                key={it.title}
                className="grid gap-1.5 border-b border-ink/10 py-6 sm:grid-cols-[0.5fr_1fr] sm:gap-8"
              >
                <h3 className="font-display text-base font-semibold tracking-tight text-ink">
                  {it.title}
                </h3>
                <p className="text-sm leading-relaxed text-ink/60">{it.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
