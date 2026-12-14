/**
 * MemMesh marketing copy & data — single source of truth for the site.
 *
 * Copy is derived from the repo's positioning docs:
 *  - docs/memmesh-launch-kit.md   (one-liner, wedge, proof points, use cases)
 *  - docs/memory-plan-spec.md     (the five pricing tiers + entitlements)
 *  - thinkfleet-memory-sdk README (install + SDK snippets)
 *
 * Anything not directly supported by those docs is marked {/* TODO *\/} at the
 * call site and uses hedged language. Never fabricate metrics.
 */

export const SITE = {
  name: "MemMesh",
  // From launch kit §0 + Product Hunt tagline. Brains-first positioning: the
  // product is the expertise you install, not the memory plumbing underneath.
  tagline: "Give any AI an expert brain.",
  oneLiner:
    "Install a domain-expert brain into any AI over MCP — grounded memory that remembers across sessions, forecasts what's next, and traces every answer to a source.",
  // Production domains: marketing = memmesh.ai, docs = docs.memmesh.ai.
  // TODO: confirm the public GitHub repo URL before launch.
  githubUrl: "https://github.com/ThinkfleetAI/memmesh",
  docsUrl: "https://docs.memmesh.ai",
  // The product console — sign up here, then manage/upgrade your subscription.
  appUrl: "https://app.memmesh.ai",
  contactUrl: "mailto:hello@thinkfleet.ai",
};

// ── Developer: SDKs + example apps (for /examples) ───────────────────────
// One row per official SDK. `install` is the copy-paste command; `repo` is the
// public source. `status` gates the badge (published vs. in progress).

export type Sdk = {
  lang: string;
  name: string; // package name
  install: string;
  repo: string;
  docs: string;
  status: "available" | "beta" | "soon";
  // A minimal, accurate quickstart for this language.
  quickstart: string;
};

export const SDKS: Sdk[] = [
  {
    lang: "TypeScript",
    name: "@thinkfleet/memory-sdk",
    install: "npm install @thinkfleet/memory-sdk",
    repo: "https://github.com/ThinkfleetAI/thinkfleet-memory-sdk",
    docs: "https://docs.memmesh.ai",
    status: "available",
    quickstart: `import { ThinkFleetMemory } from '@thinkfleet/memory-sdk'

const tf = new ThinkFleetMemory({ apiKey: 'sk-...', projectId: 'proj_...' })

// Remember something
await tf.memory.observe({
  subject: { kind: 'contact', externalId: 'sarah' },
  content: 'Prefers email over phone.',
})

// Recall it, semantically
const hits = await tf.memory.admin.search({ query: 'how to reach sarah', limit: 5 })

// Synthesize higher-order insights from what it has learned
const { insights } = await tf.memory.admin.reflect({ maxInsights: 3 })`,
  },
  {
    lang: "Python",
    name: "thinkfleet-memmesh",
    install: "pip install thinkfleet-memmesh",
    repo: "https://github.com/ThinkfleetAI/memmesh-python",
    docs: "https://docs.memmesh.ai",
    status: "soon",
    quickstart: `from memmesh import MemMesh

mm = MemMesh(api_key="sk-...", project_id="proj_...")

# Remember something
mm.memory.observe(
    "Prefers email over phone.",
    subject={"kind": "contact", "externalId": "sarah"},
)

# Recall it, semantically
hits = mm.memory.search("how to reach sarah", limit=5)

# Synthesize higher-order insights
insights = mm.memory.reflect(max_insights=3)`,
  },
  {
    lang: "Go",
    name: "github.com/ThinkfleetAI/memmesh-go",
    install: "go get github.com/ThinkfleetAI/memmesh-go",
    repo: "https://github.com/ThinkfleetAI/memmesh-go",
    docs: "https://docs.memmesh.ai",
    status: "soon",
    quickstart: `import memmesh "github.com/ThinkfleetAI/memmesh-go"

mm := memmesh.New("sk-...", "proj_...")

// Remember something
mm.Memory.Observe(ctx, memmesh.Observe{
    Subject: memmesh.Subject{Kind: "contact", ExternalID: "sarah"},
    Content: "Prefers email over phone.",
})

// Recall it, semantically
hits, _ := mm.Memory.Search(ctx, "how to reach sarah", memmesh.SearchOpts{Limit: 5})`,
  },
  {
    lang: ".NET",
    name: "MemMesh",
    install: "dotnet add package MemMesh",
    repo: "https://github.com/ThinkfleetAI/memmesh-dotnet",
    docs: "https://docs.memmesh.ai",
    status: "soon",
    quickstart: `using MemMesh;

var mm = new MemMeshClient("sk-...", "proj_...");

// Remember something
await mm.Memory.ObserveAsync(
    "Prefers email over phone.",
    subject: new Subject("contact", "sarah"));

// Recall it, semantically
var hits = await mm.Memory.SearchAsync("how to reach sarah", limit: 5);`,
  },
  {
    lang: "Rust",
    name: "memmesh",
    install: "cargo add memmesh",
    repo: "https://github.com/ThinkfleetAI/memmesh-rust",
    docs: "https://docs.memmesh.ai",
    status: "soon",
    quickstart: `use memmesh::{MemMesh, Subject};

let mm = MemMesh::new("sk-...", "proj_...");

// Remember something
mm.memory().observe("Prefers email over phone.")
    .subject(Subject::new("contact", "sarah"))
    .send().await?;

// Recall it, semantically
let hits = mm.memory().search("how to reach sarah").limit(5).send().await?;`,
  },
];

export const EXAMPLES_REPO = "https://github.com/ThinkfleetAI/memmesh-examples";

export type Example = {
  title: string;
  blurb: string;
  lang: string;
  path: string; // within the examples repo
  calls: string; // the engine surface it demonstrates
};

export const EXAMPLES: Example[] = [
  {
    title: "Predict Anything",
    blurb:
      "Declare any target and the engine predicts it from a subject's history — calibrated, provenanced, and abstaining when the signal is thin.",
    lang: "TypeScript",
    path: "typescript/predict-anything",
    calls: "memory.observe · lattice.predict (event / numeric / time / anomaly)",
  },
  {
    title: "Next Best Offer",
    blurb:
      "The full closed loop: learn from behavior, predict, let Claude pick the offer + send-time, record the outcome, and watch the patterns re-calibrate.",
    lang: "TypeScript",
    path: "typescript/next-best-offer",
    calls: "memory.observe · lattice.mine · learning.recordDecision/recordOutcome",
  },
  {
    title: "Financial Copilot",
    blurb:
      "Ingest real price history + headlines, build a portfolio-risk profile, and get calibrated buy/sell/hold calls with a self-improving reconcile loop.",
    lang: "TypeScript",
    path: "typescript/financial-copilot",
    calls: "financial.ingest* · lattice.predict · financial.reconcile/getCalibration",
  },
  {
    title: "Support Agent Memory",
    blurb:
      "A support bot that remembers every customer across sessions, surfaces related history on each ticket, and self-corrects when facts change.",
    lang: "Python",
    path: "python/support-agent",
    calls: "memory.observe/search · memory.prefetch_related · belief revision",
  },
];

// Launch-kit §9 "honest pre-launch strip" — true today, no fabricated metrics.
// NOTE: "Open SDKs" — the engine repo is private; the SDK repos are what ships
// public. Do NOT claim "Open source" wholesale until that is actually true.
export const PROOF_STRIP: string[] = [
  "Open SDKs",
  "Patent-pending",
  "Private by default",
  "MCP + SDK",
  "Backed by ThinkFleet",
];

export type Benefit = {
  title: string;
  body: string;
  icon: "compress" | "graph" | "shield";
};

// Adapted from launch-kit proof points: compression/recall, knowledge graph +
// provenance, and scopes/governance.
export const BENEFITS: Benefit[] = [
  {
    title: "Recall that compounds",
    body: "Cross-session memory with hybrid search. The engine decides what's worth keeping, so context carries from one conversation to the next without bloating your prompts.",
    icon: "compress",
  },
  {
    title: "Foresight, not just recall",
    body: "MemMesh mines behavior into patterns and forecasts the next event. Every forecast carries a confidence score, checked against what actually happened and recalibrated over time. When it says 80%, it means it.",
    icon: "graph",
  },
  {
    title: "Governed by scope",
    body: "Every memory has a scope — user, team, org — and provenance on every claim. GDPR export and erasure are built in, so you stay in control of what's remembered and why.",
    icon: "shield",
  },
];

export type Step = {
  step: string;
  title: string;
  body: string;
};

// How it works: Observe -> Learn -> Recall (the engine's loop).
export const STEPS: Step[] = [
  {
    step: "01",
    title: "Observe",
    body: "Feed MemMesh raw text or typed observations from your agent. One call — memory.observe — and the engine decides what's worth saving.",
  },
  {
    step: "02",
    title: "Learn",
    body: "It distils observations into a knowledge graph, mines behavior into patterns, and calibrates predictions against what actually happened.",
  },
  {
    step: "03",
    title: "Recall",
    body: "Search, recall, and predict. Your agent retrieves relevant context — with provenance — and gets a calibrated forecast of what's next.",
  },
];

export type UseCase = {
  slug: string;
  // `title` + `body` keep the homepage <UseCases/> list working unchanged.
  title: string;
  body: string;
  // Detail-page fields.
  eyebrow: string; // the role/department
  headline: string;
  points: { title: string; body: string }[];
};

// Role-based use cases (mirrors memorylake.ai's "Use Cases" by department).
// Each is a real job-to-be-done for the same observe → learn → recall loop.
export const USE_CASES: UseCase[] = [
  {
    slug: "engineering",
    title: "Engineering & dev agents",
    body: "Drop persistent memory into Claude Code, Cursor, or Codex via MCP in one command. A new teammate opens their editor and the agent already knows the project.",
    eyebrow: "Engineering",
    headline: "Your coding agent stops starting from zero.",
    points: [
      { title: "Onboarding context inheritance", body: "The agent already knows the architecture, the conventions, and the decisions behind them — no CLAUDE.md babysitting." },
      { title: "Decisions with provenance", body: "\"Because on May 3 you decided to drop the queue\" — every recalled fact traces to where it came from." },
      { title: "One memory across tools", body: "The same memory follows the developer from Claude Code to Cursor to review, via MCP." },
    ],
  },
  {
    slug: "sales",
    title: "Sales & revenue",
    body: "Give every rep and every AI SDR a memory of the account: past calls, objections, commitments — and a calibrated forecast of what closes next.",
    eyebrow: "Sales",
    headline: "Every account remembered, every next step predicted.",
    points: [
      { title: "Account memory that compounds", body: "Objections, champions, commitments and timing carry across every touch and every rep." },
      { title: "Next-best-action", body: "Behaviors mine the pipeline into patterns and forecast the next move — with a confidence score, not a guess." },
      { title: "Clean handoffs", body: "When an account changes owner, the memory transfers — the new rep inherits the full history." },
    ],
  },
  {
    slug: "marketing",
    title: "Marketing & growth",
    body: "Remember every segment, campaign, and creative decision — and predict the offer and send-time each user is most likely to act on.",
    eyebrow: "Marketing",
    headline: "Personalization that remembers the why, not just the click.",
    points: [
      { title: "Per-user context", body: "Preferences, prior campaigns, and the reasoning behind each decision — remembered like a great human would." },
      { title: "Next-best-offer", body: "Predict the offer and the send-time, record the outcome, and watch the patterns recalibrate against reality." },
      { title: "No prompt bloat", body: "The engine keeps what matters, so campaigns carry context without ballooning every prompt." },
    ],
  },
  {
    slug: "support",
    title: "Support & success",
    body: "Carry every customer's history, preferences, and prior decisions across conversations — and surface what they're likely to need next.",
    eyebrow: "Support",
    headline: "A support bot that remembers every customer, forever.",
    points: [
      { title: "Cross-session customer memory", body: "Every ticket opens with the full history surfaced — no \"can you repeat your issue?\"." },
      { title: "Belief revision", body: "When the facts change, the memory self-corrects instead of confidently repeating the stale answer." },
      { title: "Proactive resolution", body: "Predict the follow-up before the customer asks it." },
    ],
  },
  {
    slug: "research",
    title: "Research & analytics",
    body: "Turn scattered findings into a durable, queryable knowledge graph with provenance on every claim — and calibrated estimates where the data is thin.",
    eyebrow: "Research",
    headline: "A knowledge graph that grows with every finding.",
    points: [
      { title: "Structured recall", body: "Observations distil into a knowledge graph you can query semantically — not a pile of chat logs." },
      { title: "Provenance on every claim", body: "Trace any fact back to its source, which matters when the finding drives a decision." },
      { title: "Calibrated estimates", body: "When the signal is thin, the engine abstains or hedges instead of fabricating confidence." },
    ],
  },
  {
    slug: "operations",
    title: "Operations & compliance",
    body: "Audit-ready retention, GDPR export and erasure, and scoped memory for teams that operate under compliance requirements.",
    eyebrow: "Operations",
    headline: "Memory you can govern, audit, and defend.",
    points: [
      { title: "Scoped by design", body: "Every memory has a scope — user, team, org — so the right context stays with the right people." },
      { title: "Export & erasure built in", body: "GDPR export and right-to-erasure are first-class operations, not a support ticket." },
      { title: "Audit-ready retention", body: "Configurable retention windows up to 7 years, with provenance for every claim." },
    ],
  },
];

// ── Products: packaged offerings (the memorylake.ai "Products" mirror) ────
// These are how the same engine is sold. Each maps to real capabilities that
// exist today — no vaporware. `kind` splits packaged products from the raw
// engine layers so nav + pages can group them.

export type Offering = {
  slug: string;
  kind: "product" | "engine";
  name: string;
  tagline: string;
  blurb: string; // one paragraph, for cards
  // Detail page.
  headline: string;
  intro: string;
  features: { title: string; body: string }[];
  // The engine surface / integration this leans on — shown as a mono line.
  surface: string;
};

export const PRODUCTS: Offering[] = [
  {
    slug: "meshkey",
    kind: "product",
    name: "MeshKey",
    tagline: "One key. Your memory, in every AI.",
    blurb:
      "A private, portable memory that unlocks in every AI tool you use — Claude Code, Cursor, ChatGPT. One key carries your context, preferences, and history wherever you work.",
    headline: "One key to your memory. Everywhere you work.",
    intro:
      "Each AI you use starts from zero and forgets when the session ends. MeshKey is a single, encrypted memory that belongs to you and unlocks in any tool over MCP — so every assistant already knows your context, and you stay in control of what's remembered.",
    features: [
      { title: "Unlocks anywhere", body: "One key into Claude Code, Cursor, or ChatGPT via MCP. The same memory, everywhere you work." },
      { title: "Private & encrypted", body: "Runs on-device by default. Your memory is yours — export it or erase it at any time." },
      { title: "Multimodal", body: "Text, documents, spreadsheets, and more distil into one queryable memory." },
      { title: "Remembers the why", body: "Every fact carries provenance, so recall comes with the reasoning behind it." },
    ],
    surface: "memory.observe · memory.search · MCP",
  },
  {
    slug: "team-brain",
    kind: "product",
    name: "Team Brain",
    tagline: "Shared memory your whole team can trust.",
    blurb:
      "A governed org memory: a shared knowledge graph with scopes, provenance, and compliance built in — so institutional knowledge stops disappearing every time someone switches context.",
    headline: "The knowledge your company keeps re-learning, remembered once.",
    intro:
      "Every new chat, new hire, and team switch makes your AI start from zero. Team Brain is a shared memory scoped to your org — decisions, conventions, and context that any authorised agent can recall, with governance and audit built in from the start.",
    features: [
      { title: "Scoped access", body: "Memory is scoped to user, team, or org — the right context reaches the right people, and no one else." },
      { title: "Governed & auditable", body: "Provenance on every claim, configurable retention, and audit-ready export." },
      { title: "Conflict-aware", body: "When two sources disagree, conflicts are flagged and reconciled — not silently averaged." },
      { title: "Compliance built in", body: "GDPR export and erasure, SSO, and VPC deployment for teams under real requirements." },
    ],
    surface: "scopes · provenance · compliance",
  },
  {
    slug: "mesh-router",
    kind: "product",
    name: "Mesh Router",
    tagline: "The gateway that wires any agent into the mesh.",
    blurb:
      "The infrastructure layer: an MCP gateway plus SDKs in five languages that connect any agent, tool, or app to MemMesh — one API for observe, recall, and predict.",
    headline: "One integration. Every agent connected to memory.",
    intro:
      "Mesh Router is the connective tissue: a single MCP gateway and native SDKs (TypeScript, Python, Go, .NET, Rust) that route observations in and recall + predictions out. Drop it in once and every agent in your stack shares the same governed memory.",
    features: [
      { title: "MCP gateway", body: "Standards-based Model Context Protocol — drop into Claude Code, Cursor, or Codex in one command." },
      { title: "Five native SDKs", body: "TypeScript, Python, Go, .NET, and Rust — the same observe/recall/predict surface in your language." },
      { title: "One API, three verbs", body: "observe what happens, recall what matters, predict what's next — nothing else to learn." },
      { title: "Routes to the right scope", body: "Every call resolves to the correct memory scope and project automatically." },
      { title: "Reason across every brain", body: "One MeshKey federates a single query across all the brains you're entitled to — linking shared entities at query time and merging facts with per-brain provenance, without ever merging their stores." },
    ],
    surface: "MCP gateway · SDKs (TS · Py · Go · .NET · Rust)",
  },
];

// ── Engine layers: the platform capabilities (the moat) ──────────────────
export const ENGINE_LAYERS: Offering[] = [
  {
    slug: "memory",
    kind: "engine",
    name: "Memory",
    tagline: "Recall that compounds.",
    blurb:
      "Cross-session persistent memory with hybrid search and a knowledge graph. The engine decides what's worth keeping, so context carries between conversations without bloating your prompts.",
    headline: "Persistent memory that decides what's worth keeping.",
    intro:
      "Feed the engine raw text or typed observations and it distils them into a knowledge graph with hybrid semantic + keyword search. Context carries from one session to the next — with provenance on every claim, and none of the prompt bloat.",
    features: [
      { title: "Hybrid search", body: "Semantic + keyword recall over a knowledge graph, not a flat log of chats." },
      { title: "Engine-decided retention", body: "It keeps what matters and lets the rest go, so prompts stay lean." },
      { title: "Provenance on every claim", body: "Trace any recalled fact back to the observation it came from." },
    ],
    surface: "memory.observe · memory.search · memory.reflect",
  },
  {
    slug: "predictions",
    kind: "engine",
    name: "Predictions",
    tagline: "Foresight, not just recall.",
    blurb:
      "Declare any target and the engine predicts it from a subject's history — calibrated, provenanced, and abstaining when the signal is thin. This is the layer mem0 and MemoryLake have no answer for.",
    headline: "Declare a target. Get a calibrated forecast of what's next.",
    intro:
      "This is the wedge. MemMesh doesn't just remember — it forecasts. Declare any target (an event, a number, a time, an anomaly) and the engine predicts it from a subject's history, with a confidence score checked against what actually happened and recalibrated over time. When it says 80%, it means it.",
    features: [
      { title: "Predict any target", body: "Event, numeric, time-to-event, or anomaly — one general predict() surface, not a fixed menu." },
      { title: "Calibrated confidence", body: "Every forecast is scored against reality and recalibrated, so the number is honest." },
      { title: "Abstains when unsure", body: "Thin signal? The engine hedges or abstains instead of fabricating certainty." },
    ],
    surface: "lattice.predict (event · numeric · time · anomaly)",
  },
  {
    slug: "behaviors",
    kind: "engine",
    name: "Behaviors",
    tagline: "From patterns to next-best-action.",
    blurb:
      "The engine mines behavior into emergent patterns and closes the loop: predict, let the agent act, record the outcome, and watch the patterns recalibrate. Decisions and outcomes are first-class.",
    headline: "Learn from behavior. Act. Record the outcome. Repeat.",
    intro:
      "Behaviors turns raw activity into a self-improving loop. The engine mines patterns, recommends the next best action, records the decision and its outcome as first-class items, and recalibrates — so the system gets sharper the more it's used.",
    features: [
      { title: "Pattern mining", body: "Emergent behaviors surface from activity without hand-authored rules." },
      { title: "Decision → outcome loop", body: "Decisions and outcomes are first-class, so credit is assigned and the model self-corrects." },
      { title: "Recalibrates continuously", body: "Every recorded outcome feeds back into the next prediction." },
    ],
    surface: "lattice.mine · learning.recordDecision / recordOutcome",
  },
];

export const ALL_OFFERINGS = [...PRODUCTS, ...ENGINE_LAYERS];

// ── Brain Store: the marketplace of publishable, installable brains ───────
// A brain is a domain-scoped memory (grounded facts + the reasoning to use
// them) that any model installs over MCP via the Mesh Router. HONESTY: only
// mark a brain `live` when it actually exists and is reachable. Everything
// else is `soon` (roadmap / design-partner), shown as a preview so the catalog
// is aspirational without pretending unavailable brains are purchasable today.
export type Brain = {
  slug: string;
  name: string;
  domain: string; // category chip
  blurb: string;
  grounding: string; // what data it's grounded in (the trust anchor)
  // HONESTY: "live" is reserved for a brain that is fully populated (all data)
  // AND has its procedures (predictions/forecasts) configured — a product a
  // consumer can install and rely on. "preview" is a reproducible benchmark
  // demonstration that is NOT full coverage. "soon" is roadmap. Nothing is
  // marked "live" until the data + procedures are genuinely complete.
  status: "live" | "preview" | "soon";
  price?: string; // shown only when honest & set; omit otherwise
  proofHref?: string; // link to a reproducible benchmark / detail
};

export const BRAIN_STORE = {
  eyebrow: "Brain Store",
  headline: "Install expertise. Not another prompt.",
  intro:
    "A brain is a domain-scoped memory any model installs over MCP — grounded facts plus the reasoning to use them. Browse public brains, or publish your own and earn when others install it. Models are becoming commodities; expertise isn't.",
  // HONESTY: nothing here is a fully-populated, purchasable product yet. The
  // SEC brain is a reproducible benchmark PREVIEW (34 questions, specific
  // filings) — not full 10-K coverage and no forecasting procedures. The rest
  // are roadmap. Only promote a brain to `live` once its data + procedures are
  // genuinely complete (see memmesh-benchmarks/SPECIALIZED-BRAINS.md).
  brains: [
    {
      slug: "finance-10k",
      name: "SEC Finance Brain",
      domain: "Finance",
      blurb:
        "A 34-question grounded demonstration: precise figures from specific recent 10-K filings, every answer traced to the filing. A preview of the mechanism — not full SEC coverage or forecasting yet.",
      grounding: "Specific 10-K filings from data.sec.gov (benchmark set)",
      status: "preview",
      price: "Reproducible benchmark",
      proofHref: "https://github.com/ThinkfleetAI/memmesh-benchmarks",
    },
    {
      slug: "kubernetes",
      name: "Kubernetes Brain",
      domain: "DevOps",
      blurb:
        "Cluster architecture, failure modes, and upgrade paths — so your coding agent already knows Kubernetes instead of hallucinating YAML.",
      grounding: "Curated K8s docs, KEPs & incident write-ups",
      status: "soon",
    },
    {
      slug: "aws-architect",
      name: "AWS Architect Brain",
      domain: "Cloud",
      blurb:
        "Well-Architected patterns, service limits, and cost trade-offs, retrieved with provenance — not a stale training-cutoff approximation.",
      grounding: "AWS reference architectures & service docs",
      status: "soon",
    },
    {
      slug: "tax-cpa",
      name: "Tax & CPA Brain",
      domain: "Accounting",
      blurb:
        "Filing rules, thresholds, and treatment questions grounded in current guidance, so every answer traces to a citable source.",
      grounding: "Published tax code & guidance",
      status: "soon",
    },
    {
      slug: "medical-coding",
      name: "Medical Coding Brain",
      domain: "Healthcare",
      blurb:
        "ICD/CPT lookups and coding rules with an audit trail on every claim — the governance a healthcare workflow actually requires.",
      grounding: "Published coding standards",
      status: "soon",
    },
    {
      slug: "legal-contracts",
      name: "Legal Contracts Brain",
      domain: "Legal",
      blurb:
        "Clause libraries, standard positions, and redline rationale — recalled with the reasoning behind each, not just the text.",
      grounding: "Curated clause & playbook corpus",
      status: "soon",
    },
  ] as Brain[],
};

// ── Rich detail content for each offering's page ─────────────────────────
// Keyed by slug so the base offering arrays stay lean. Every section is
// optional — the page renders only what's present. NO fabricated metrics:
// outcomes are qualitative value statements, not invented percentages.
export type OfferingDetail = {
  outcomes?: { title: string; body: string }[]; // "what you get"
  howItWorks?: { title: string; body: string }[]; // ordered steps
  capabilities?: { group: string; items: string[] }[]; // grouped bullets
  faqs?: { q: string; a: string }[];
};

export const OFFERING_DETAILS: Record<string, OfferingDetail> = {
  meshkey: {
    outcomes: [
      { title: "Never re-explain yourself", body: "Every assistant opens already knowing your context — no re-briefing, no pasted history." },
      { title: "Your memory, your control", body: "On-device by default and encrypted. Export it or erase it whenever you want." },
      { title: "Works where you already work", body: "Claude Code, Cursor, ChatGPT, and any MCP client read the same memory." },
    ],
    howItWorks: [
      { title: "Install once", body: "One command wires MeshKey into your tools over MCP. No database to run." },
      { title: "Work normally", body: "As you use your assistants, the engine decides what's worth keeping — you don't manage it." },
      { title: "Switch tools freely", body: "Move from Claude Code to Cursor to ChatGPT; your memory unlocks in each, instantly." },
    ],
    capabilities: [
      { group: "Yours", items: ["On-device by default", "Encrypted at rest", "Export & erase on demand"] },
      { group: "Portable", items: ["MCP connector for any client", "One key, every tool", "Multimodal — text, docs, more"] },
      { group: "Smart", items: ["Hybrid semantic recall", "Provenance on every claim", "Calibrated predictions"] },
    ],
    faqs: [
      { q: "Is my memory private?", a: "Yes. MeshKey runs on-device by default and is encrypted. You can export or erase everything at any time." },
      { q: "Which tools does it work with?", a: "Any tool that speaks MCP — Claude Code, Cursor, Codex, ChatGPT — plus the SDK for your own apps." },
      { q: "Do I have to manage what's remembered?", a: "No. The engine decides what's worth keeping so your prompts don't bloat. You can always review, export, or erase." },
    ],
  },
  "team-brain": {
    outcomes: [
      { title: "Knowledge survives turnover", body: "Decisions, conventions, and context stay with the org when people come and go." },
      { title: "Onboard into context", body: "A new hire's agent inherits the team's memory instead of starting from zero." },
      { title: "Govern who sees what", body: "Scoped access and provenance mean the right context reaches the right people — and no one else." },
    ],
    howItWorks: [
      { title: "Connect your sources", body: "Feed Team Brain from your agents, tools, and docs — it distils them into a shared knowledge graph." },
      { title: "Scope by team & org", body: "Every memory carries a scope, so access is intentional, not accidental." },
      { title: "Agents recall with provenance", body: "Any authorised agent retrieves the shared context — with a source for every claim." },
      { title: "Audit & export", body: "Configurable retention, audit-ready export, and GDPR erasure are built in." },
    ],
    capabilities: [
      { group: "Knowledge", items: ["Shared knowledge graph", "Cross-session, cross-agent recall", "Conflict detection & reconciliation"] },
      { group: "Governance", items: ["User / team / org scopes", "Provenance on every claim", "Configurable retention up to 7 years"] },
      { group: "Compliance", items: ["GDPR export & erasure", "Audit log of access", "SSO & VPC deployment"] },
    ],
    faqs: [
      { q: "How is access controlled?", a: "Every memory has a scope — user, team, or org — enforced on retrieval, with SSO for identity and an audit trail for access." },
      { q: "What happens when two sources disagree?", a: "Conflicts are flagged and reconciled rather than silently averaged, so the team isn't acting on a stale or contradictory fact." },
      { q: "Is it compliance-ready?", a: "Team Brain ships GDPR export and erasure, provenance, and audit-ready retention. Compliance posture depends on your deployment; talk to us for specifics." },
    ],
  },
  "mesh-router": {
    outcomes: [
      { title: "One integration, every agent", body: "Wire the gateway in once; every agent in your stack shares the same governed memory." },
      { title: "Three verbs, nothing to learn", body: "observe what happens, recall what matters, predict what's next — that's the whole surface." },
      { title: "Routes to the right scope", body: "Every call resolves to the correct project and memory scope automatically." },
    ],
    howItWorks: [
      { title: "Drop in the gateway", body: "Add the MCP gateway to Claude Code, Cursor, or Codex — or call the SDK from your own app." },
      { title: "Point your agents at it", body: "Observations flow in; recall and predictions flow out, over one API." },
      { title: "Scope resolves automatically", body: "The router maps each request to the right project, tenant, and memory scope." },
    ],
    capabilities: [
      { group: "Connect", items: ["MCP gateway for any client", "TypeScript SDK (more languages coming)", "One API: observe · recall · predict"] },
      { group: "Route", items: ["Per-project / per-tenant routing", "Scope-aware resolution", "Governed access"] },
      { group: "Operate", items: ["Consistent surface everywhere", "Provenance end to end", "Metered usage"] },
    ],
    faqs: [
      { q: "MCP or SDK?", a: "Both reach the same engine. Use the MCP gateway for drop-in tool integration, or the SDK to embed memory in your own product." },
      { q: "Which languages does the SDK support?", a: "TypeScript is available today; Python, Go, .NET, and Rust are on the way. The MCP path works with any MCP-capable client now." },
      { q: "Hosted or self-hosted?", a: "Both are available. The hosted platform runs at app.memmesh.ai — connect any MCP client to a brain with a project token. Prefer to keep data in your network? Self-host the stack (MemMesh Edge), or run the local engine fully on-device with no key." },
    ],
  },
  memory: {
    outcomes: [
      { title: "Recall that compounds", body: "Context carries from one session to the next instead of resetting each time." },
      { title: "No prompt bloat", body: "The engine keeps what matters and lets the rest go, so prompts stay lean." },
      { title: "Provenance on every claim", body: "Trace any recalled fact back to the observation it came from." },
    ],
    howItWorks: [
      { title: "Observe", body: "Feed raw text or typed observations — one call, memory.observe." },
      { title: "Distil", body: "The engine turns observations into a knowledge graph with hybrid semantic + keyword search." },
      { title: "Recall", body: "Retrieve relevant context, with provenance, in any later session." },
    ],
    faqs: [
      { q: "How is this different from RAG?", a: "RAG retrieves chunks from a static corpus. Memory learns about a subject over time, tracks changing facts, and carries provenance — a lifecycle, not a lookup." },
      { q: "What gets stored?", a: "The engine decides what's worth keeping from what you observe, distilling it into a queryable graph rather than a flat log." },
    ],
  },
  predictions: {
    outcomes: [
      { title: "Forecast any target", body: "Event, number, time-to-event, or anomaly — one general predict() surface." },
      { title: "Calibrated confidence", body: "Every forecast is scored against reality and recalibrated, so the number is honest." },
      { title: "Abstains when unsure", body: "Thin signal yields a hedge or a pass, not fabricated certainty." },
    ],
    howItWorks: [
      { title: "Learn from history", body: "Predictions build on the subject's accumulated memory." },
      { title: "Declare a target", body: "Ask for any outcome; the engine forecasts it with a confidence score." },
      { title: "Record & recalibrate", body: "Feed the outcome back; the next forecast gets sharper." },
    ],
    faqs: [
      { q: "What can it predict?", a: "Any declared target — an event, a numeric value, a time-to-event, or an anomaly — from a subject's history." },
      { q: "How honest is the confidence?", a: "Calibrated against actual outcomes: across the times it says 80%, the event should happen about 8 in 10. When the signal is thin, it abstains." },
    ],
  },
  behaviors: {
    outcomes: [
      { title: "Patterns without rules", body: "Emergent behaviors surface from activity — no hand-authored rules to maintain." },
      { title: "Decision → outcome loop", body: "Decisions and outcomes are first-class, so credit is assigned and the model self-corrects." },
      { title: "Sharper over time", body: "Every recorded outcome feeds back into the next recommendation." },
    ],
    howItWorks: [
      { title: "Mine", body: "The engine mines behavior into emergent patterns." },
      { title: "Recommend", body: "It surfaces the next best action for a subject." },
      { title: "Record & learn", body: "Log the decision and its outcome; the loop recalibrates." },
    ],
    faqs: [
      { q: "Do I have to write rules?", a: "No. Behaviors are mined from activity rather than hand-authored, then refined by the decision→outcome loop." },
    ],
  },
};

// ── Solutions: by vertical (maps to the Lago vertical estimators) ─────────
export type Solution = {
  slug: string;
  name: string;
  tagline: string;
  blurb: string;
  headline: string;
  intro: string;
  points: { title: string; body: string }[];
  // Whether this maps to a shipped vertical estimator or is design-partner led.
  status: "estimator" | "design-partner";
};

export const SOLUTIONS: Solution[] = [
  {
    slug: "finance",
    name: "Finance & investing",
    tagline: "From stateless advisors to trusted partners.",
    blurb:
      "Portfolio-aware AI that remembers a client's holdings, risk profile, and prior calls — and makes calibrated buy/sell/hold decisions with a self-improving reconcile loop.",
    headline: "AI that remembers the portfolio and owns its calls.",
    intro:
      "A financial copilot resets every session and forgets what it recommended last week. With the finance estimator, MemMesh ingests price history and headlines, builds a portfolio-risk profile, and issues calibrated calls it later reconciles against what actually happened.",
    points: [
      { title: "Portfolio memory", body: "Holdings, risk tolerance, and prior decisions carry across every session." },
      { title: "Calibrated calls", body: "Buy / sell / hold with a confidence score that's checked against outcomes." },
      { title: "Self-improving", body: "A reconcile loop measures calibration and sharpens the next call." },
    ],
    status: "estimator",
  },
  {
    slug: "healthcare",
    name: "Healthcare & life sciences",
    tagline: "Memory that's audit-ready by construction.",
    blurb:
      "Optional health estimators, provenance on every claim, and audit-ready retention with export and erasure — for teams that operate under real compliance requirements.",
    headline: "Longitudinal context, governed end to end.",
    intro:
      "Care and research need memory that persists and can be defended. The health estimator adds domain-specific predictions on top of a memory layer that carries provenance on every claim, with configurable retention and built-in export and erasure.",
    points: [
      { title: "Longitudinal memory", body: "Context persists across encounters instead of resetting each visit." },
      { title: "Provenance & audit", body: "Every claim traces to its source, with retention windows up to 7 years." },
      { title: "Export & erasure", body: "Right-to-erasure and export are first-class operations." },
    ],
    status: "estimator",
  },
  {
    slug: "commerce",
    name: "Commerce & retail",
    tagline: "Predict what each shopper wants next.",
    blurb:
      "A memory of every shopper — preferences, history, intent — plus a forecast of the next purchase and the moment to make the offer. The predictive-wallet pattern, on your storefront.",
    headline: "Recall the shopper. Predict the purchase.",
    intro:
      "Commerce is where recall-plus-prediction pays off directly. MemMesh remembers each shopper's preferences and history, then predicts the next best offer and send-time, records the outcome, and recalibrates — turning memory into revenue.",
    points: [
      { title: "Shopper memory", body: "Preferences, past purchases, and intent signals in one queryable profile." },
      { title: "Next-best-offer", body: "Predict the offer and the timing most likely to convert — with a confidence score." },
      { title: "Closed loop", body: "Record each outcome so the recommendations get sharper over time." },
    ],
    status: "design-partner",
  },
  {
    slug: "support",
    name: "Customer support & CX",
    tagline: "Every customer remembered across every channel.",
    blurb:
      "Carry each customer's history and preferences across conversations and channels, self-correct when facts change, and surface what they're likely to need before they ask.",
    headline: "A support experience that never forgets a customer.",
    intro:
      "Support is the clearest case for cross-session memory. MemMesh carries every customer's history across channels, revises its beliefs when facts change, and predicts the follow-up — so agents (human or AI) open every ticket already caught up.",
    points: [
      { title: "Cross-channel memory", body: "History follows the customer across chat, email, and voice." },
      { title: "Belief revision", body: "When facts change, memory self-corrects instead of repeating the stale answer." },
      { title: "Proactive support", body: "Predict the next issue and resolve it before it's raised." },
    ],
    status: "design-partner",
  },
];

// ── Mega-nav configuration ────────────────────────────────────────────────
export type NavColumn = {
  title: string;
  links: { label: string; href: string; desc?: string; external?: boolean }[];
};

export type NavItem = {
  label: string;
  href?: string; // set when it's a plain link (no dropdown)
  external?: boolean;
  columns?: NavColumn[]; // set when it's a dropdown
};

export const NAV: NavItem[] = [
  { label: "Brain Store", href: "/brain-store" },
  {
    label: "Products",
    columns: [
      {
        title: "Products",
        links: PRODUCTS.map((p) => ({
          label: p.name,
          href: `/products/${p.slug}`,
          desc: p.tagline,
        })),
      },
      {
        title: "Engine",
        links: ENGINE_LAYERS.map((e) => ({
          label: e.name,
          href: `/products/${e.slug}`,
          desc: e.tagline,
        })),
      },
    ],
  },
  {
    label: "Solutions",
    columns: [
      {
        title: "By industry",
        links: SOLUTIONS.map((s) => ({
          label: s.name,
          href: `/solutions/${s.slug}`,
          desc: s.tagline,
        })),
      },
      {
        title: "By team",
        links: USE_CASES.map((u) => ({
          label: u.title,
          href: `/use-cases/${u.slug}`,
          desc: u.eyebrow,
        })),
      },
    ],
  },
  { label: "Pricing", href: "/pricing" },
  {
    label: "Resources",
    columns: [
      {
        title: "Developers",
        links: [
          { label: "Docs", href: SITE.docsUrl, desc: "Guides & API reference", external: true },
          { label: "Examples & SDKs", href: "/examples", desc: "Runnable apps in 5 languages" },
          { label: "GitHub", href: SITE.githubUrl, desc: "Star & contribute", external: true },
        ],
      },
      {
        title: "Learn",
        links: [
          { label: "Benchmarks", href: "/benchmarks", desc: "How we measure — reproducibly" },
          { label: "Blog", href: "/blog", desc: "Notes from the team" },
        ],
      },
    ],
  },
  { label: "Open Source", href: "/open-source" },
];

// ── Interactive MeshKey demo (homepage centerpiece) ───────────────────────
// Stat tiles shown in the MeshKey header. Illustrative of one user's memory,
// not a live metric — kept obviously exemplary (a named persona).
export type StatTile = { value: string; label: string };

export const MESHKEY_DEMO = {
  owner: "Your MeshKey",
  badges: ["PRIVATE", "ENCRYPTED", "PORTABLE"],
  stats: [
    { value: "13,247", label: "Entities" },
    { value: "327", label: "Agents" },
    { value: "410K", label: "Messages" },
    { value: "1,021", label: "Predictions" },
    { value: "766", label: "PDF" },
    { value: "47", label: "Video" },
    { value: "199", label: "Images" },
    { value: "93", label: "Skills" },
  ] as StatTile[],
  tabs: [
    "My Memory",
    "Multimodal",
    "Security",
    "Conflicts",
    "Traceability",
    "Isolation",
    "Predictions",
    "Skills",
  ],
  prompt: "What's in my memory — and what's next?",
  // Per-tab content. "My Memory" renders the animated chat; every other tab
  // renders its panel below so the tabs actually do something. Each maps to a
  // real MemMesh capability — no fabricated metrics.
  panels: {
    Multimodal: {
      title: "One memory, every modality",
      body: "Text, PDFs, spreadsheets, images, audio, and video all distil into a single queryable memory — not a pile of files.",
      stats: [
        { value: "766", label: "PDF" },
        { value: "47", label: "Video" },
        { value: "199", label: "Images" },
        { value: "30", label: "Audio" },
      ],
    },
    Security: {
      title: "Private & encrypted by default",
      body: "Runs on-device by default and stays encrypted at rest. Your memory is yours.",
      points: [
        "On-device by default — not in someone else's pipeline",
        "Encrypted at rest",
        "Export or erase at any time (GDPR-ready)",
      ],
    },
    Conflicts: {
      title: "Belief revision, not silent averaging",
      body: "When two sources disagree, MemMesh flags the conflict and reconciles it — instead of confidently repeating a stale fact.",
      points: [
        "12 active conflicts flagged in this memory",
        "Self-corrects when the facts change",
        "You see what changed and why",
      ],
    },
    Traceability: {
      title: "Provenance on every claim",
      body: "Every recalled fact traces back to the observation it came from — so recall arrives with the reasoning behind it.",
      points: [
        "\"Because on May 3 you decided X\"",
        "Auditable chain of custody",
        "Defensible to a user, a manager, or a regulator",
      ],
    },
    Isolation: {
      title: "Scoped by design",
      body: "Every memory carries a scope — user, team, or org — so the right context stays with the right people and nothing leaks across.",
      points: ["User / team / org scopes", "Access is intentional, not accidental", "Per-project isolation"],
    },
    Predictions: {
      title: "Foresight, not just recall",
      body: "The layer a pure memory store can't match: declare any target and MemMesh forecasts it from your history — calibrated, and it abstains when the signal is thin.",
      prediction: true,
    },
    Skills: {
      title: "Reusable skills",
      body: "Beyond facts and events, MemMesh remembers skills — reusable procedures your agent can recall and apply across tools.",
      stats: [{ value: "93", label: "Skills" }],
    },
  },
  // Left panel: a stateless assistant. Right panel: MemMesh. Rendered as an
  // animated, typed chat. Lines are chunked so the typewriter feels natural.
  without: {
    label: "AI without MemMesh",
    sub: "ChatGPT · Claude · any LLM",
    lines: [
      "I don't have access to any stored memories. Each conversation with me starts fresh.",
      "Could you tell me what you'd like to know?",
    ],
  },
  with: {
    label: "AI with your MemMesh",
    sub: "Claude Code · Cursor · your memory",
    lines: [
      "Your MeshKey holds 13,247 entities across 6 memory layers. Here's the summary:",
      "• Background: senior PM in EdTech, Shanghai. Prefers concise replies.",
      "• Facts: 2,841 verified — 12 active conflicts flagged.",
      "• Events: 1,456 timestamped. Last: yesterday's investor call.",
      "• Provenance: every claim traces to its source.",
    ],
    // The kicker MemoryLake can't match — a calibrated prediction.
    prediction: {
      target: "renewal_due",
      value: "2026-07-01",
      confidence: 0.82,
      note: "Your agent doesn't just remember. It tells you what's next.",
    },
  },
};

export type Tier = {
  code: string;
  name: string;
  price: string;
  interval?: string;
  blurb: string;
  highlight?: boolean;
  cta: string;
  href: string;
  features: string[];
};

// Mirrors docs/memory-plan-spec.md — the five Lago tiers. Codes match the spec.
// Tier ladder + price points mirror mem0.ai/pricing. Each `href` deep-links
// straight to checkout with the plan preselected (app honors ?plan=).
export const TIERS: Tier[] = [
  {
    code: "memory-free",
    name: "Free",
    price: "$0",
    interval: "forever",
    blurb: "Wire memory into your agent and ship your first project.",
    cta: "Start free",
    href: `${SITE.appUrl}/subscribe?plan=memory-free`,
    features: [
      "1,000 subjects",
      "1 project",
      "1,000 predictions / mo",
      "10,000 events / mo (fair-use)",
      "Community support",
    ],
  },
  {
    code: "memory-starter",
    name: "Starter",
    price: "$19",
    interval: "/mo",
    blurb: "For solo builders and small agents going to production.",
    cta: "Subscribe",
    href: `${SITE.appUrl}/subscribe?plan=memory-starter`,
    features: [
      "5,000 subjects",
      "1 project",
      "5,000 predictions / mo",
      "50,000 events / mo (fair-use)",
      "Community support",
    ],
  },
  {
    code: "memory-growth",
    name: "Growth",
    price: "$79",
    interval: "/mo",
    blurb: "Scaling teams — more projects, compliance, prediction overage.",
    highlight: true,
    cta: "Subscribe",
    href: `${SITE.appUrl}/subscribe?plan=memory-growth`,
    features: [
      "25,000 subjects",
      "3 projects",
      "20,000 predictions / mo (+$2 / 1k)",
      "200,000 events / mo (fair-use)",
      "Compliance: export, audit, erasure",
      "Email support",
    ],
  },
  {
    code: "memory-pro",
    name: "Pro",
    price: "$249",
    interval: "/mo",
    blurb: "Production-grade — unlimited projects, SSO, a vertical estimator, VPC.",
    cta: "Subscribe",
    href: `${SITE.appUrl}/subscribe?plan=memory-pro`,
    features: [
      "100,000 subjects",
      "Unlimited projects",
      "50,000 predictions / mo (+$1.50 / 1k)",
      "500,000 events / mo (fair-use)",
      "Compliance + SSO + VPC",
      "1 vertical estimator (health or finance)",
      "Private Slack support",
    ],
  },
  {
    code: "memory-enterprise",
    name: "Enterprise",
    price: "Custom",
    blurb: "Unlimited scale, on-device deployment, 7-year audit retention.",
    cta: "Contact sales",
    href: `${SITE.contactUrl}?subject=MemMesh%20Enterprise`,
    features: [
      "Unlimited subjects, projects & predictions",
      "7-year (2555-day) audit retention",
      "Compliance + SSO + VPC + on-device",
      "Both verticals (health & finance)",
      "SLA support + negotiated overage",
    ],
  },
];

// Feature comparison matrix — columns align 1:1 with TIERS order
// (Free, Starter, Growth, Scale, Enterprise). Values mirror
// docs/memory-plan-spec.md; booleans render as a check / dash.
export type CompareRow = { label: string; values: (string | boolean)[] };

export const COMPARISON: CompareRow[] = [
  { label: "Subjects", values: ["1,000", "5,000", "25,000", "100,000", "Unlimited"] },
  { label: "Projects", values: ["1", "1", "3", "Unlimited", "Unlimited"] },
  { label: "Predictions / mo", values: ["1,000", "5,000", "20,000", "50,000", "Unlimited"] },
  { label: "Events / mo (fair-use)", values: ["10,000", "50,000", "200,000", "500,000", "Unlimited"] },
  { label: "Prediction overage", values: [false, false, "$2 / 1k", "$1.50 / 1k", "Negotiated"] },
  { label: "Active triggers", values: ["3", "25", "Unlimited", "Unlimited", "Unlimited"] },
  { label: "Retention", values: ["30 days", "90 days", "180 days", "365 days", "7 years"] },
  { label: "Compliance — export, audit, erasure", values: [false, false, true, true, true] },
  { label: "SSO / SAML", values: [false, false, false, true, true] },
  { label: "VPC deployment", values: [false, false, false, true, true] },
  { label: "Vertical estimators (health / finance)", values: [false, false, false, "1 included", "Both"] },
  { label: "On-device deployment", values: [false, false, false, false, true] },
  { label: "Support", values: ["Community", "Community", "Email", "Private Slack", "SLA"] },
];

export const FOOTER_NAV: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Products",
    links: [
      { label: "Brain Store", href: "/brain-store" },
      { label: "MeshKey", href: "/products/meshkey" },
      { label: "Team Brain", href: "/products/team-brain" },
      { label: "Mesh Router", href: "/products/mesh-router" },
      { label: "All products", href: "/products" },
    ],
  },
  {
    title: "Solutions",
    links: [
      { label: "Finance & investing", href: "/solutions/finance" },
      { label: "Healthcare", href: "/solutions/healthcare" },
      { label: "Commerce & retail", href: "/solutions/commerce" },
      { label: "Support & CX", href: "/solutions/support" },
    ],
  },
  {
    title: "Use cases",
    links: [
      { label: "Engineering", href: "/use-cases/engineering" },
      { label: "Sales", href: "/use-cases/sales" },
      { label: "Support", href: "/use-cases/support" },
      { label: "Operations", href: "/use-cases/operations" },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Examples & SDKs", href: "/examples" },
      { label: "Blog", href: "/blog" },
      { label: "Docs", href: SITE.docsUrl },
      { label: "GitHub", href: SITE.githubUrl },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "ThinkFleet", href: "https://thinkfleet.ai" },
      { label: "Contact", href: SITE.contactUrl },
      { label: "Design partners", href: SITE.contactUrl },
    ],
  },
  {
    title: "Legal",
    // Mirrors the repo's PRIVACY_POLICY.md / TERMS_OF_USE.md.
    links: [
      { label: "Privacy Policy", href: "/legal/privacy" },
      { label: "Terms of Use", href: "/legal/terms" },
      { label: "Security", href: "/legal/security" },
    ],
  },
];
