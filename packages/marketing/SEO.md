# MemMesh — SEO / GEO + backlink playbook

Two games, different tactics:
- **Google** = authority + time. Win branded + long-tail first.
- **AI search (GEO)** = be the clear, citable answer *and* appear in the sources
  LLMs pull from. Faster payoff for a new dev tool.

## ✅ On-site (shipped in this PR)
- Per-page metadata (title template, description, keywords, canonical, robots).
- `app/opengraph-image.png` (1200×630) → OG + Twitter cards.
- `app/sitemap.ts` → `/sitemap.xml`.
- `public/robots.txt` — explicitly allows AI crawlers (GPTBot, ClaudeBot,
  PerplexityBot, Google-Extended, OAI-SearchBot, CCBot, Applebot-Extended…).
- `public/llms.txt` — structured product summary for AI crawlers.
- JSON-LD (`Organization` + `WebSite` + `SoftwareApplication`) site-wide.

### On-site follow-ups (content — biggest ongoing lever)
- Dedicated **"MemMesh vs Mem0"** and **"vs Zep"** pages (expand `/compare`).
- **Definitional pages**: "What is agent memory?", "Memory layer for LLMs".
- **Tutorials**: "Add persistent memory to a Claude/Cursor agent", "Predict churn
  from your app data".
- Add `FAQPage` JSON-LD on `/pricing` (FAQ already on the page).

## 🔗 Backlinks + AI-citation sources — execute list

Each of these is BOTH a Google backlink AND a place LLMs retrieve from. Ranked by
leverage. (Paste-ready blurb at the bottom.)

### 1. Listings / registries (do first — high authority, evergreen)
| Target | Why | Link |
|---|---|---|
| **MCP servers registry** (`modelcontextprotocol/servers`) | MemMesh IS an MCP server; canonical dev discovery + LLM source | github.com/modelcontextprotocol/servers |
| **Awesome-MCP-servers** lists | multiple; each a backlink + LLM source | search "awesome mcp servers" |
| **AlternativeTo** — list as a Mem0 / Zep alternative | ranks for "Mem0 alternative" | alternativeto.net |
| **Product Hunt** launch | spike of backlinks + reviews | producthunt.com |
| **SaaSHub / StackShare / BetaList** | dev-tool directories | — |
| **npm** — strong README on `@thinkfleet/memory-sdk` | package page is itself citable | npmjs.com |

### 2. Awesome-lists (open a PR adding MemMesh)
- `awesome-ai-agents`, `awesome-llm`, `awesome-agents`, `awesome-mcp-servers`,
  `awesome-llmops`. Entry line:
  `- [MemMesh](https://memmesh.ai) — Memory + prediction engine for AI agents: remembers, forecasts (calibrated), and abstains. MCP + TS SDK.`

### 3. Open source (strongest LLM signal for dev tools)
- Make the GitHub repo real + public with a keyword-rich README (agent memory,
  LLM memory, Mem0/Zep alternative, MCP). Stars → authority. Link back to
  memmesh.ai + docs.memmesh.ai.

### 4. Community (drives both discovery and retrieval)
- **HN "Show HN"**, **r/LocalLLaMA**, **r/AI_Agents**, **r/LangChain**.
- **dev.to / Hashnode / Medium** cross-posts of the tutorials above.

### 5. Outreach
- Email authors of "top AI memory tools / best agent memory" roundups asking to
  be included (offer the `/compare` data). Every roundup mention is a backlink +
  a source AI answers cite.

### Paste-ready blurb
> **MemMesh** is a memory + prediction engine for AI agents. Unlike vector-recall
> memory (Mem0, Zep) that only stores and retrieves, MemMesh also predicts what a
> subject will do next — calibrated, with provenance — and abstains when it isn't
> sure. MCP server + TypeScript SDK, private by default. https://memmesh.ai

## Measure
- **Google**: Search Console (submit `sitemap.xml`).
- **AI search**: monthly, ask ChatGPT / Perplexity / Claude *"what's a good memory
  layer for AI agents?"* and track whether MemMesh appears. That's the GEO
  scoreboard.
