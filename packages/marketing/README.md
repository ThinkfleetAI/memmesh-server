# MemMesh — Marketing Site

The public marketing website for **MemMesh**: a persistent, on-device memory
layer for AI agents that remembers across sessions, forecasts what's next, and
stays compliant.

This is a **self-contained** Next.js 15 (App Router) + React 18 + TypeScript +
Tailwind CSS app. It does **not** import from any other package in the monorepo.

> ⚠️ **This is a scaffold.** Copy is real and sourced from the repo's positioning
> docs, but several values are placeholders. Search the codebase for `TODO`
> (and `{/* TODO */}` in JSX) before shipping — notably the GitHub/docs URLs,
> the legal pages (which must render full canonical text), and any social-proof
> metrics (never fabricate; see `docs/memmesh-launch-kit.md` §9).

## Run it

```bash
# from packages/marketing/
bun install && bun dev
# or
npm install && npm run dev
```

Then open http://localhost:3010.

```bash
bun run build && bun start   # production build
```

## Structure

```
app/
  layout.tsx            # root layout + metadata
  page.tsx              # homepage — composes the section components
  globals.css           # Tailwind entry + brand tokens
  pricing/page.tsx      # full pricing table (5 tiers) + FAQ
  docs/page.tsx         # external redirect to the docs site
  legal/
    LegalPage.tsx       # shared shell for legal stubs
    privacy|terms|security/page.tsx
  components/
    Nav.tsx Hero.tsx CodeSample.tsx ProofStrip.tsx
    Benefits.tsx HowItWorks.tsx UseCases.tsx
    Differentiation.tsx Enterprise.tsx
    PricingTeaser.tsx PricingCards.tsx Footer.tsx
    Logo.tsx Button.tsx          # shared primitives
lib/
  content.ts            # ALL copy, tiers, nav — single source of truth
tailwind.config.ts      # brand color #9675FF + ink palette
```

## Deploy (standalone project — own domain)

This is its **own deployable project**, separate from everything else in the
monorepo, and is intended to publish to its **own domain** (`memmesh.ai`).

**Vercel (recommended).** Create a *new* Vercel project pointing at this
directory and assign the domain:

```bash
# from packages/marketing/
vercel link            # create a NEW project (do not attach to another app)
vercel --prod          # build + deploy
vercel domains add memmesh.ai
```

Set the Vercel project **Root Directory** to `packages/marketing` if importing
the monorepo from Git. Framework is auto-detected (see `vercel.json`).

**Docker (alternative).** A standalone container is provided:

```bash
docker build -t memmesh-marketing .
docker run -p 3010:3010 memmesh-marketing
```

> Before going live, replace the placeholder URLs in `lib/content.ts`
> (`githubUrl`, `docsUrl`, `appUrl`) and point `docsUrl` at the MemMesh docs.

## Where the copy / claims come from

| Source | Used for |
| --- | --- |
| `docs/memmesh-launch-kit.md` | one-liner, the "remember vs predict" wedge, proof points, pre-launch strip, use cases |
| `docs/memory-plan-spec.md` | the five pricing tiers, subjects/predictions/events model, retention, verticals |
| `docs/pricing-page-snippet.tsx` | pricing card structure (adapted) |
| `thinkfleet-memory-sdk/README.md` | install command + SDK code sample |
| `PRIVACY_POLICY.md` / `TERMS_OF_USE.md` / `SECURITY.md` | legal page section outlines |

## Brand

Primary purple `#9675FF` (`brand-500`). Dark "ink" palette for the hero, code
section, differentiation table, and footer. No Activepieces branding anywhere —
this site is 100% MemMesh.

## Honesty guardrails (do not remove)

Per the launch kit, the site only states claims that are true today: open
source, patent-pending, private/on-device by default, MCP + SDK, backed by
ThinkFleet. Compliance language is hedged ("compliance-ready / SOC 2-aligned"),
**not** a certification claim. Metrics are placeholders marked `TODO` until each
rung of the social-proof ladder is real.
