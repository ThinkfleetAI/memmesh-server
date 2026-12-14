# MemMesh — Documentation Site

The public documentation for **MemMesh**: a persistent, self-improving memory
layer for AI agents.

This is a **self-contained** [Nextra v3](https://nextra.site) (Next.js 15 +
MDX, Pages router) + React 18 + TypeScript app, using `nextra-theme-docs`. It
does **not** import from any other package in the monorepo.

Ported off Mintlify (which has no static export) so it can be built into an
amd64 container in CI and served from the cluster — exactly like the marketing
site.

## Run it

```bash
# from packages/docs/
npm install && npm run dev
```

Then open http://localhost:3011.

```bash
npm run build && npm start   # production build (Next standalone)
```

## Structure

```
pages/
  _meta.json               # top-level section order (Get Started → API Reference)
  index.mdx                # landing / introduction
  overview/                # Get Started: welcome, quickstart, concepts
  concepts/                # Core Concepts: memory-model, scopes, lattice-and-patterns, lifecycle
  integrations/            # claude-code, cursor, sdk-typescript, mcp-overview
  self-hosting/            # docker, configuration, licensing-and-caps
  api-reference/           # overview
  <dir>/_meta.json         # per-section page order + titles
theme.config.tsx           # MemMesh branding (purple #9675FF, GitHub + project links)
next.config.mjs            # Nextra wrapper + output: "standalone"
public/                    # favicon.svg, robots.txt
Dockerfile                 # Next standalone → node server.js on port 3011
```

Content uses Nextra components from `nextra/components` — `<Callout>`,
`<Tabs>` / `<Tabs.Tab>`, and `<Cards>` / `<Cards.Card>`. Frontmatter
`title` / `description` is read by the theme. Sidebar navigation is driven by
the `_meta.json` files.

## Deploy

This is its **own deployable project**, intended to publish to
`docs.memmesh.ai`. It is built into an **amd64 container in GitHub Actions**
(see `Dockerfile`) and served from the cluster behind the shared ALB — the same
deploy shape as `packages/marketing`. The container runs the Next standalone
server (`node server.js`) on port **3011**.

```bash
docker build -t memmesh-docs .
docker run -p 3011:3011 memmesh-docs
```

## Brand

Primary purple `#9675FF`. Logo is the "MemMesh" wordmark (purple "Mem" accent);
the logo links to https://memmesh.ai. GitHub / docs repository links point at
`https://github.com/ThinkfleetAI/memmesh`.
