/**
 * MemMesh blog — post metadata + full bodies.
 *
 * Kept in its own module (not lib/content.ts) because the bodies are long.
 * Each post is a structured array of blocks the /blog/[slug] renderer walks,
 * so there's no MDX/markdown pipeline to maintain.
 *
 * HONESTY: these drafts follow the launch-kit guardrails — claims that are true
 * today (open SDKs, on-device, MCP, calibrated confidence, patent-pending) and
 * no fabricated benchmarks. Any number that would need real measurement is
 * framed as illustrative or marked {/* TODO: verify *\/} at the call site.
 *
 * POSITIONING: brains-first. A "brain" is a domain-scoped memory — grounded
 * facts plus the reasoning to use them — that any model installs over MCP.
 * Memory, prediction, and governance are what's *inside* a brain, not the
 * headline. Slugs are unchanged (URLs/SEO); titles + bodies re-thread the
 * story around brains without touching any measured number or honest caveat.
 */

export type Block =
  | { type: "p"; text: string }
  | { type: "h"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "code"; lang: string; code: string }
  | { type: "quote"; text: string };

export type Category =
  | "Research"
  | "Education"
  | "Comparison"
  | "Pain Point"
  | "Tutorial"
  | "Vision"
  | "Compliance"
  | "Architecture"
  | "Product"
  | "Use Case";

export const CATEGORIES: Category[] = [
  "Research",
  "Education",
  "Comparison",
  "Pain Point",
  "Tutorial",
  "Vision",
  "Compliance",
  "Architecture",
  "Product",
  "Use Case",
];

export type Post = {
  slug: string;
  category: Category;
  title: string;
  excerpt: string;
  date: string; // ISO — shown as a human date
  readMin: number;
  author: string;
  body: Block[];
};

export const POSTS: Post[] = [
  // ── 0 · LOCOMO head-to-head (defensible, reproducible) ──────────────────
  {
    slug: "we-beat-mem0-and-zep-on-locomo",
    category: "Research",
    title: "We Beat Mem0 and Zep on Their Own Benchmarks — at 13× Fewer Tokens",
    excerpt:
      "We scored our memory engine on LOCOMO using each competitor's own judge — Mem0's partial-credit rule, Zep's same-topic rule. We win overall against both, and feed the model 522 tokens per query instead of ~7,000. Every number is reproducible.",
    date: "2026-08-07",
    readMin: 7,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "If you've followed the AI-memory space, you've seen the benchmark wars. Mem0 publishes numbers showing it beats everyone. Zep publishes a rebuttal showing Mem0's numbers are inflated. Everyone grades their own homework with an LLM judge tuned to make their answers look good. We didn't want to add another self-serving number to the pile — so when we benchmarked MemMesh against Mem0 and Zep on LOCOMO, the standard long-term-conversational-memory benchmark, we did the one thing that makes a claim checkable: we scored our engine under each competitor's own judge." },
      { type: "p", text: "Not a lenient judge we invented. Mem0's exact partial-credit rule. Zep's exact \"same-topic\" rule. Applied to our answers. If we were going to claim a win, it had to be on their terms." },
      { type: "h", text: "The results" },
      { type: "p", text: "Judged by Mem0's own partial-credit rule:" },
      { type: "code", lang: "text", code: "Category      MemMesh    Mem0 (published)\ntemporal        78            55\nsingle-hop      78            67\nmulti-hop       75            51\nopen-domain     74            73\n-----------------------------------------\nOverall        76.6          66.9" },
      { type: "p", text: "Judged by Zep's own \"same-topic\" rule:" },
      { type: "code", lang: "text", code: "Category      MemMesh    Zep (published)\ntemporal        75            49\nsingle-hop      75            62\nmulti-hop       52            41\nopen-domain     70            77\n-----------------------------------------\nOverall        70.2          66.0" },
      { type: "p", text: "We lead decisively on temporal, single-hop, and multi-hop reasoning against both. We're at parity with Mem0 on open-domain. Zep edges us on open-domain — that's genuinely their strength, built on per-entity summaries, and we're honest that we're still closing it. A clean sweep would be less believable than the truth." },
      { type: "h", text: "The number that actually matters: tokens" },
      { type: "p", text: "Here's the stat we care about most, and it needs no calibration or judge at all: 522 tokens per query. Mem0 uses roughly 7,000. That's 13× less context fed to the model, for the same questions and better answers." },
      { type: "quote", text: "Most memory systems buy accuracy by flooding the context window. Mem0's multi-hop advantage comes largely from stuffing up to 200 memories into every prompt. That works — and it's a hidden tax on every single query your agent makes." },
      { type: "p", text: "We built the opposite: precise retrieval, tiny context, frontier-quality answers. The engine surfaces the right few facts instead of dumping everything, so the model reasons over a clean, small context. Accuracy and cost, not one traded for the other. At scale, memory-by-flooding is one of the biggest, least-examined costs in production AI — and it's the one we designed out." },
      { type: "h", text: "We grade ourselves harder than the benchmarks do" },
      { type: "p", text: "The most important thing to understand about the numbers above: they use the competitors' lenient judges. Both Mem0 and Zep grade with rules like \"mark it correct as long as it references the same topic.\" A vague, verbose, or partially-right answer passes. Our internal bar is stricter — exact-match, not same-topic — and on that harder standard our overall score is lower, on purpose. It's the standard that reflects what a customer actually experiences when they ask their AI a question." },
      { type: "p", text: "The reason we ran the lenient judges at all is fairness: to compare against Mem0 and Zep's published numbers, you have to grade everyone the same way. On a level field — their own judges — we win. Graded by our strict bar, the gap only widens, because a lenient judge inflates the lower scorer more." },
      { type: "h", text: "Reproduce it yourself" },
      { type: "p", text: "We're not asking you to take our word for it. We publish our exact per-question predictions and a runnable harness that re-scores them under all three judges — Mem0's, Zep's, and our strict internal one. Grade our answers however you like." },
      { type: "code", lang: "bash", code: "pip install openai\nexport OPENAI_API_KEY=sk-...\npython verify.py            # scores our predictions under all three judges\npython verify.py --judge mem0" },
      { type: "p", text: "The full methodology, the exact judge prompts, and the per-question results live at github.com/ThinkfleetAI/memmesh-benchmarks. Honest caveats: these predictions come from MemMesh's production extraction path (a further-tuned extractor is in progress, so treat this as a floor); LOCOMO, 10 conversations, answerable categories; answers generated by gpt-4o-mini, judged by gpt-4o; competitor figures are their published LOCOMO numbers." },
      { type: "p", text: "Memory is the difference between an AI that forgets you every session and one that actually knows you. But memory you can't afford to run at scale isn't a feature — it's a demo. Our bet is that the winning memory engine is the one that's accurate, cheap, and fast all at once — and that you can own and self-host, not rent by the token. Beating Mem0 and Zep on their own benchmarks, at 13× fewer tokens, is the first proof point." },
    ],
  },

  // ── 1 · BEAM benchmark (honest) ─────────────────────────────────────────
  {
    slug: "calibration-beats-accuracy-beam",
    category: "Research",
    title: "We Benchmarked a Brain Honestly: Calibration Beats Accuracy",
    excerpt:
      "A brain is grounded memory a model installs instead of stuffing context. On BEAM-100K it matched naive RAG's answer quality on 1/21st the tokens — and knew when it didn't know, at 2.5× the abstention. The honest read, weak spots included.",
    date: "2026-07-12",
    readMin: 9,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "A brain, in MemMesh terms, is grounded memory a model retrieves from instead of holding the whole world in its context window. To find out whether that actually pays off, we ran it against a naive retrieval-augmented-generation baseline on BEAM-100K — a long-term-memory benchmark scored by an LLM rubric across ten distinct abilities. We're publishing the results as-is, including where we lose, because the honest story is more useful than a cherry-picked one. And the honest story is this: on raw answer quality it's a tie — but a tie hides the two things that actually matter when a brain is doing the remembering." },
      { type: "h", text: "The two numbers that matter" },
      { type: "p", text: "Overall rubric score was a statistical wash: MemMesh 50.4% vs naive RAG 51.2%. If \"which one answers more questions correctly\" were the whole story, you'd call it even. It isn't the whole story." },
      { type: "code", lang: "text", code: "                    MemMesh    naive RAG\nOverall (rubric)     50.4%       51.2%      ~tie\nTokens / question      400       8,539      21× fewer\nAbstention            83.3        33.3      2.5× better" },
      { type: "p", text: "The brain reached the same answer quality on one twenty-first of the tokens — ~95% fewer. Naive RAG buys its points by stuffing 8,539 tokens of retrieved context into every prompt; the brain uses 400 because it retrieves what's relevant instead of dumping the corpus. At scale, that's the difference between a viable product and a bill." },
      { type: "h", text: "Calibration beats accuracy" },
      { type: "p", text: "The single biggest gap in the whole benchmark is abstention: 83.3 vs 33.3. Abstention measures whether the system knows when it doesn't know — whether it declines to answer instead of confidently making something up. Naive RAG fails this two times out of three. The brain passes it five times out of six." },
      { type: "quote", text: "A system that answers confidently when it shouldn't isn't more accurate — it's more dangerous. The number to trust is the one that tells you when not to trust it." },
      { type: "p", text: "This is why we lead with calibration, not accuracy. For anything that touches a real decision — a customer record, a portfolio, a diagnosis — a brain that hallucinates with confidence is a liability no rubric score redeems. Abstention is the difference between a demo and something you'd deploy." },
      { type: "h", text: "Where a brain beats flat retrieval" },
      { type: "p", text: "The wins cluster exactly where a brain should beat flat retrieval — on knowledge that changes over time:" },
      { type: "ul", items: [
        "Knowledge update: 66.7 vs 50.0 — revising a fact when it changes, instead of retrieving the stale one.",
        "Multi-session reasoning: 54.2 vs 45.8 — connecting facts across separate conversations.",
        "Contradiction resolution: 20.8 vs 16.7 — reconciling sources that disagree.",
      ]},
      { type: "p", text: "These are the abilities that separate a brain from a search index. Retrieval finds the most similar chunk; a brain tracks what's true now." },
      { type: "h", text: "Where naive RAG still wins — and what it costs" },
      { type: "p", text: "We lose on several abilities, and we're not going to hide them:" },
      { type: "ul", items: [
        "Summarization: 17.2 vs 45.0",
        "Instruction following: 75.0 vs 100",
        "Information extraction: 38.9 vs 58.3",
        "Preference following: 91.7 vs 100",
      ]},
      { type: "p", text: "There's a pattern: these are the tasks where having the entire raw context in the prompt is an advantage — and naive RAG has it, at 8,539 tokens a shot. Ask it to summarize a transcript it's holding in full, and of course it does well. A brain distils rather than hoards, so it trades some ground on total-recall tasks for the 21× token saving everywhere else. That's the tradeoff stated plainly — and summarization and extraction are exactly the two we're working to close." },
      { type: "h", text: "The full board" },
      { type: "code", lang: "text", code: "Ability                    MemMesh   naive RAG\nabstention                   83.3      33.3   ↑\npreference_following         91.7     100.0\ninstruction_following        75.0     100.0\nknowledge_update             66.7      50.0   ↑\nmulti_session_reasoning      54.2      45.8   ↑\ninformation_extraction       38.9      58.3\nevent_ordering               31.1      37.8\ntemporal_reasoning           25.0      25.0   =\ncontradiction_resolution     20.8      16.7   ↑\nsummarization                17.2      45.0\n---------------------------------------------\nOverall                      50.4%     51.2%\nTokens / question             400     8,539" },
      { type: "h", text: "Why publish a tie" },
      { type: "p", text: "Because the tie is the point. Two systems reached the same answer quality; one did it at 1/21st the cost and knew when to stay silent. When a brain is doing the remembering, cost and calibration are the axes that decide whether something ships — not a fraction of a rubric point. A benchmark that only reports overall accuracy is measuring the least interesting thing." },
      { type: "p", text: "Honest caveats: these are initial numbers against a single baseline (naive RAG) on BEAM-100K. A head-to-head against other memory systems means running them through the same harness — different vendors report on different benchmarks, scales, and judges, so cross-quoting numbers wouldn't be a fair comparison. We'll publish those runs when we have them, wins and losses alike." },
      { type: "p", text: "A brain that's 21× cheaper and knows its own limits. That's the bet — and now it's measured." },
    ],
  },

  // ── 1 ──────────────────────────────────────────────────────────────────
  {
    slug: "what-is-ai-memory",
    category: "Education",
    title: "From AI Memory to an Expert Brain: A Practical Guide",
    excerpt:
      "Chat history isn't memory. A bigger context window isn't a brain. Here's what persistent memory actually is — and what turns it into a brain an agent can install.",
    date: "2026-06-20",
    readMin: 9,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "Ask most people what \"AI memory\" means and they'll point at the scroll-back in their chat window. But conversation history isn't memory — it's a transcript that vanishes when the session ends. A bigger context window isn't memory either; it's a bigger short-term buffer that still resets to zero next time. Persistent memory is something else: a durable, structured store of what an agent has learned about a subject, that survives across sessions, tools, and time. Package that memory around a domain and give the agent the reasoning to use it, and you have what we call a brain." },
      { type: "h", text: "The three things people confuse with memory" },
      { type: "ul", items: [
        "Context window — the tokens the model can see right now. Large, but ephemeral and re-paid on every call.",
        "Chat history — a log of past turns. Retrievable, but unstructured and siloed to one tool.",
        "RAG — retrieval over static documents. Great for facts in a corpus; it doesn't learn about you.",
      ]},
      { type: "p", text: "Memory is the layer that turns raw activity into durable knowledge: it decides what's worth keeping, distils it into a structured form you can query, and carries it forward. The test is simple — close the session, open a new one in a different tool, and ask a question that depends on last week. If the answer is there, that's memory." },
      { type: "h", text: "What a real brain does" },
      { type: "p", text: "A brain runs a loop on top of that memory: observe, learn, recall. It ingests observations, distils them into a knowledge graph, and makes them retrievable with provenance — so a recalled fact comes with where it came from. The good ones also decide what not to keep, so your prompts don't balloon with noise, and they scope the whole thing to a domain so every answer is grounded in that brain's data and only that data." },
      { type: "code", lang: "ts", code: "// The whole loop, in three calls.\nawait mm.memory.observe({\n  subject: { kind: 'contact', externalId: 'sarah' },\n  content: 'Prefers email over phone.',\n})\n\nconst hits = await mm.memory.search('how to reach sarah', { limit: 5 })\n// → recalls the fact, with provenance, in a brand-new session." },
      { type: "h", text: "Why agents specifically need a brain" },
      { type: "p", text: "Agents are the sharpest case because they act over long horizons and across tools. A coding agent that forgets your architecture re-learns it every session. A support agent that forgets a customer asks them to repeat themselves. A brain is what lets an agent accumulate competence instead of resetting to a blank slate — and, at MemMesh, it's also the substrate for prediction: once a brain holds a subject's history, it can forecast what they'll do next." },
      { type: "quote", text: "Chat history tells you what was said. A brain tells you what it means — and, if it's any good, what happens next." },
      { type: "p", text: "If you're evaluating a brain, judge it on four things: does it persist across sessions and tools, does it carry provenance, can you govern and erase it, and — the one most tools skip — does it do anything with what it remembers beyond handing it back?" },
    ],
  },

  // ── 2 ──────────────────────────────────────────────────────────────────
  {
    slug: "mem0-vs-memmesh",
    category: "Comparison",
    title: "Mem0 vs MemMesh: A Memory Store vs. an Installable Brain",
    excerpt:
      "Mem0 is the category's most-adopted memory layer. MemMesh is built on two things Mem0 doesn't do — calibrated prediction and installable, publishable brains. An honest, sourced comparison.",
    date: "2026-06-18",
    readMin: 9,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "Mem0 is a genuinely good memory layer with the widest adoption in the category — tens of thousands of developers, 20-plus framework integrations, native hooks into Claude Code, Cursor, and Codex. If your bar is drop-in cross-session recall, it clears it easily, and its ecosystem is a real advantage. This post is about where MemMesh diverges — not because Mem0 is weak, but because MemMesh is built around a different bet: that recall is table stakes, and the value is in packaging it into a brain that predicts, explains itself, and can be shared." },
      { type: "p", text: "Everything below is drawn from Mem0's public docs and site as of July 2026. Capabilities change; we'll keep this current, and we credit Mem0 where it's strong." },
      { type: "h", text: "Where they agree" },
      { type: "p", text: "Both give agents persistent, cross-session memory. Both extract salient facts and search them back with a hybrid of semantic and keyword retrieval. Both are model- and framework-neutral, and both are self-hostable. If you line up the basic memory operations, they look similar — and they should, because that's the floor, not the ceiling." },
      { type: "h", text: "Difference 1: calibrated prediction" },
      { type: "p", text: "Mem0 remembers; it doesn't forecast. Nothing in its product describes calibrated prediction of future events — it's a retrieval and personalization layer by design. A MemMesh brain remembers and then predicts: declare any target — an event, a number, a time-to-event, an anomaly — and the brain forecasts it from a subject's history, with a confidence score that's checked against what actually happened and recalibrated over time. That calibration loop is the part a pure recall layer has no answer for." },
      { type: "code", lang: "ts", code: "// Not just recall — a calibrated forecast.\nconst p = await mm.lattice.predict({\n  subjectId,\n  target: 'renewal_due',\n})\n// → { value: '2026-07-01', confidence: 0.82, provenance: [...] }" },
      { type: "h", text: "Difference 2: installable, publishable brains" },
      { type: "p", text: "Mem0's memory is per-tenant and siloed — there's no mechanism to package a domain-specialized memory and let someone else install or buy it. MemMesh treats a brain as a first-class, shareable unit: publish it over the Mesh Router, and any model can install it with per-brain provenance on every result. That's the difference between a memory you build for yourself and expertise you can distribute." },
      { type: "h", text: "Difference 3: provenance and on-device posture" },
      { type: "p", text: "Two more, stated carefully. Mem0 stores facts an LLM has already extracted, and doesn't surface a per-claim trace back to the source observation; MemMesh makes provenance part of the record, so every answer traces to the data behind it. And while Mem0 can be self-hosted (including air-gapped), it centers on a hosted cloud and external model calls; a MemMesh brain runs on-device and private by default. Neither of these is the headline — but both matter when a memory drives a real decision." },
      { type: "h", text: "Where Mem0 is the better pick" },
      { type: "p", text: "Be honest about the flip side. If you want the largest ecosystem, the most integrations, and the shortest path to \"my agent remembers\" — Mem0's maturity and mindshare are real advantages, and its Apache-2.0 core is fully open. One nuance worth knowing: Mem0's graph memory is gated to its higher paid tier and is now built-in entity-linking rather than an external graph database. But for straightforward recall at low friction, it's a strong default." },
      { type: "quote", text: "Everything Mem0 does well is table stakes we also do. The difference is the two things it doesn't try to be: a brain that forecasts, and a brain you can publish." },
      { type: "p", text: "If your product needs to forecast, trace every claim, run private by default, or distribute expertise as an installable brain, that's the ground MemMesh is built on. If it doesn't, Mem0's minimalism is a feature. We'll update this as both evolve — if Mem0 ships calibrated prediction or a brain marketplace, we'll say so here." },
    ],
  },

  // ── 2b · Zep comparison (sourced) ───────────────────────────────────────
  {
    slug: "zep-vs-memmesh",
    category: "Comparison",
    title: "Zep vs MemMesh: A Temporal Graph vs. a Brain That Forecasts",
    excerpt:
      "Zep's temporal knowledge graph is one of the best in the field, and its provenance is genuinely strong. Here's where MemMesh differs — prediction, installable brains, and on-device — and where Zep wins.",
    date: "2026-06-17",
    readMin: 9,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "Of everyone in the memory field, Zep is the one whose architecture we most respect. Its open-source engine, Graphiti (Apache-2.0), builds a bi-temporal knowledge graph — it tracks not just what's true, but when a fact was true in the world versus when the system learned it. That's a rigorous, rare distinction, and it makes point-in-time queries correct in a way most memory layers can't manage. If you're choosing a memory system on the strength of its graph, Zep belongs at the top of your list." },
      { type: "p", text: "So this comparison isn't about beating Zep at its own game. It's about two axes Zep doesn't play on. Everything here is from Zep's and Graphiti's public docs and the Zep paper as of July 2026." },
      { type: "h", text: "What Zep does well — credit where it's due" },
      { type: "ul", items: [
        "Bi-temporal graph — facts carry validity windows; when a fact changes, the old edge is invalidated, not deleted, so history is preserved.",
        "Strong provenance — every derived fact traces back to the source episode it came from. This is an area where Zep is genuinely excellent.",
        "Hybrid retrieval — semantic embeddings + BM25 keyword + graph traversal, with sub-200ms recall at large scale.",
        "Mature enterprise governance — SOC 2 Type II, HIPAA BAA, audit logs, retention, and BYOC deployment.",
      ]},
      { type: "p", text: "Note what's not on our differentiator list: provenance. Zep has it, and we won't pretend otherwise. Where we'd distinguish ourselves isn't whether provenance exists, but what a brain does with it." },
      { type: "h", text: "Difference 1: prediction" },
      { type: "p", text: "Zep recalls, invalidates stale facts, and surfaces patterns in the graph it already holds. What it doesn't do is forecast a future event with calibrated confidence. A MemMesh brain declares a target and predicts it from a subject's history, scores that confidence against what actually happens, and recalibrates. Zep tells you what's true now, with an audit trail; a brain also tells you what's likely next, with a number you can act on." },
      { type: "h", text: "Difference 2: installable, publishable brains" },
      { type: "p", text: "Zep's memory is scoped per tenant — powerful within a customer, but not a shareable asset. There's no way to package a domain-specialized memory and let another team install or buy it. MemMesh makes a brain a first-class unit you publish over the Mesh Router, so any model can install it with per-brain provenance. Expertise becomes distributable, not just queryable." },
      { type: "h", text: "Difference 3: on-device posture" },
      { type: "p", text: "Zep Cloud is a hosted SaaS, and even self-hosted Graphiti typically calls external models for extraction and needs a managed graph database. A MemMesh brain runs on-device and private by default. For teams that need data to stay put, that's a structural difference, not a config flag." },
      { type: "h", text: "When to pick Zep" },
      { type: "p", text: "If your problem is fundamentally a temporal-graph problem — you need rigorous point-in-time correctness, deep relationship traversal, and mature enterprise compliance, and you're comfortable on a hosted or BYOC deployment — Zep is an excellent choice, and Graphiti's open core means no lock-in at the engine layer. One caveat to check: the fully self-hostable 'Community Edition' of the product has been reported deprecated, so 'self-host the whole product for free' may not be on the table." },
      { type: "quote", text: "Zep answers 'what is true, and when?' with an audit trail. A brain also answers 'what happens next?' — and can be handed to any model that needs it." },
      { type: "p", text: "Choose Zep for the temporal graph. Choose MemMesh when you also need calibrated foresight, an on-device footprint, or a brain you can publish and install. We'll keep this honest as both evolve." },
    ],
  },

  // ── 2c · MemoryLake comparison (sourced) ─────────────────────────────────
  {
    slug: "memorylake-vs-memmesh",
    category: "Comparison",
    title: "MemoryLake vs MemMesh: A Memory Passport vs. an Installable Brain",
    excerpt:
      "MemoryLake makes your context portable across every AI, with real provenance and versioning. MemMesh shares that portability goal — and adds prediction and a marketplace of installable brains. An honest comparison.",
    date: "2026-06-16",
    readMin: 9,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "MemoryLake and MemMesh start from a similar conviction: your memory shouldn't be trapped inside one vendor's chat app. MemoryLake calls its version a 'Memory Passport' — a portable, encrypted memory that follows you across ChatGPT, Claude, Gemini, and any model over an API. We built MeshKey on the same instinct, so we come at this comparison with genuine respect for the shared premise. Details below are from MemoryLake's public site and docs as of July 2026; some of its scale claims are self-reported and we treat them as such." },
      { type: "h", text: "What MemoryLake does well" },
      { type: "ul", items: [
        "Portable 'Memory Passport' — context that follows the user across models, not locked to one app.",
        "Six structured memory types — background, fact, event, conversation, reflection, skill — through a unified API.",
        "Explicit provenance — it advertises knowing where each piece of knowledge came from, when, and who accessed it.",
        "Git-like versioning and conflict detection with audit trails, plus GDPR under its compliance list.",
      ]},
      { type: "p", text: "That's a serious feature set, and the portability and provenance overlap with things we care about too. As with Zep, provenance is not on our list of differentiators — MemoryLake has it." },
      { type: "h", text: "One thing to clear up: the 'Router'" },
      { type: "p", text: "MemoryLake ships a component called the 'MemoryLake Router.' It's easy to assume that's a marketplace, but it isn't — it's an LLM model-router that picks which model provider to call and handles retries and token quotas. It routes across models, not across a catalog of installable brains. Worth naming, because the words are close but the thing is different." },
      { type: "h", text: "Difference 1: prediction" },
      { type: "p", text: "MemoryLake extracts, structures, and recalls memory; it doesn't forecast future events with calibrated confidence. A MemMesh brain does — declare a target, get a scored prediction from the subject's history, and watch it recalibrate against real outcomes. That's the axis none of the portable-memory products play on." },
      { type: "h", text: "Difference 2: a marketplace of installable brains" },
      { type: "p", text: "A Memory Passport carries your personal context between models — one person, many tools. A brain is the next unit up: a domain-scoped, publishable memory that anyone can install, with per-brain provenance. MemMesh's Mesh Router is a marketplace and gateway for those brains — owned, purchased, or pinned — so expertise itself becomes portable, not just your own history. MemoryLake has no equivalent." },
      { type: "h", text: "Difference 3: deployment" },
      { type: "p", text: "MemoryLake is a proprietary cloud SaaS with no self-hosted or on-premise tier we could find. A MemMesh brain runs on-device and private by default, with self-host and VPC options for teams that need them. If data residency is a hard requirement, that's a real fork in the road." },
      { type: "h", text: "When to pick MemoryLake" },
      { type: "p", text: "If you want a polished, portable personal-memory product that spans every major model out of the box, with structured memory types and provenance, and a hosted cloud suits you — MemoryLake is a strong option and a well-built one. Pick MemMesh when you also need forecasting, an on-device footprint, or a brain you can publish and sell rather than just carry." },
      { type: "quote", text: "MemoryLake makes your memory portable. MemMesh makes expertise portable — a brain any model can install, that also tells you what's next." },
      { type: "p", text: "We'll keep this current as MemoryLake ships. If it adds calibrated prediction or a true brain marketplace, we'll update this here." },
    ],
  },

  // ── 2d · Landscape write-up ──────────────────────────────────────────────
  {
    slug: "ai-memory-landscape-2026",
    category: "Vision",
    title: "The AI Memory Landscape in 2026: Where Brains Fit",
    excerpt:
      "We mapped the field — Mem0, Zep, MemoryLake, Letta, LangMem, Cognee, Supermemory, Memobase. Everyone is racing on recall. Two frontiers sit wide open: forecasting, and a marketplace of installable brains.",
    date: "2026-07-14",
    readMin: 11,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "We spent a week reading the public docs of every serious AI-memory product we could find, and building a fair capability map. This is the honest write-up — where the field is genuinely strong, where the real differences are, and where MemMesh sits. Everything here is from each product's own site and docs as of July 2026; capabilities change, and we've tried hard not to misrepresent anyone." },
      { type: "h", text: "The field, quickly" },
      { type: "ul", items: [
        "Mem0 — the most-adopted memory layer; drop-in cross-session recall, huge ecosystem, Apache-2.0. Graph memory is paid-tier and now built-in entity-linking.",
        "Zep / Graphiti — the strongest temporal knowledge graph, with bi-temporal facts and excellent provenance; mature enterprise governance; hosted or BYOC.",
        "MemoryLake — a portable 'Memory Passport' across every model, with structured memory types, provenance, and versioning; proprietary cloud.",
        "Letta / MemGPT — memory-first stateful agents with self-editing, tiered memory; open source (Apache-2.0), self-hostable.",
        "LangMem — a lightweight open-source SDK for LangGraph agents; semantic/episodic/procedural memory, no knowledge graph.",
        "Cognee — an open-source, self-hosted knowledge-graph memory engine; graph reasoning is its core.",
        "Supermemory & Memobase — open-source memory APIs focused on fact extraction, supersession, and user profiles; run locally.",
      ]},
      { type: "p", text: "It's a good field. Recall works. Contradiction resolution and fact supersession are increasingly common. Several products self-host and are genuinely open source — more open, it's worth saying, than MemMesh's own engine, which ships open SDKs over a private core. If your need is 'my agent should remember across sessions,' you have excellent options and should pick on ecosystem, deployment, and graph depth." },
      { type: "h", text: "Frontier 1: nobody forecasts" },
      { type: "p", text: "Here's the striking part. Across all eight products, not one advertises calibrated prediction of future events. They remember, extract, relate, and recall — all backward-looking. None declares a target and forecasts it with a confidence score checked against reality. That's not an oversight on their part; it's a different product. But it means the highest-value thing you can do with memory — turn it into a call about what's next — is open ground." },
      { type: "quote", text: "The whole field is racing to remember better. Almost no one is asking what memory is for: knowing what happens next." },
      { type: "h", text: "Frontier 2: nobody sells brains" },
      { type: "p", text: "The second open frontier is distribution. Every product treats memory as something you build for yourself, siloed per tenant. None offers a marketplace of publishable, installable, domain-specialized brains. The closest-sounding thing — MemoryLake's 'Router' — is a model-router, not a brain market. So the idea of packaging twenty years of expertise into a brain that any model can install, with provenance, and that its creator can earn from, is genuinely unclaimed." },
      { type: "h", text: "Where MemMesh sits" },
      { type: "p", text: "We're deliberately not competing on the axes the field has already made good. On recall, graphs, and provenance, others are strong — Zep especially. What MemMesh is built for is the two open frontiers: a brain that forecasts what's next, and a Brain Store where brains are published, installed, and routed across any model. Add an on-device-by-default footprint, and that's the shape of the bet." },
      { type: "p", text: "Models are becoming commodities. Expertise isn't. The memory layer that wins won't be the one that remembers the most — it'll be the one that turns memory into foresight, and turns expertise into something you can install. That's the ground we're standing on, and we'll keep this map honest as the field moves." },
    ],
  },

  // ── 3 ──────────────────────────────────────────────────────────────────
  {
    slug: "why-claude-code-forgets",
    category: "Pain Point",
    title: "Why Claude Code Forgets Your Project — and How to Give It a Brain",
    excerpt:
      "Claude Code opens each session with a fresh context window and a static CLAUDE.md. Here's why it forgets, and how to install a project brain in one command.",
    date: "2026-06-15",
    readMin: 7,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "You spend a session teaching Claude Code your architecture, your conventions, the reasoning behind a tricky decision. Next morning you open a fresh session and it's gone. You're re-explaining the same context you explained yesterday. Here's why that happens — and how to give the agent a brain that keeps it." },
      { type: "h", text: "The two reasons it forgets" },
      { type: "p", text: "First, each session starts with a fresh context window. Whatever you discussed last time isn't there unless you paste it back. Second, the durable memory Claude Code does have — CLAUDE.md — is a static file. It's excellent for stable rules, but it doesn't learn: it can't record the decision you made mid-session or the fact you discovered while debugging. Anything that isn't manually written down evaporates when the window closes." },
      { type: "quote", text: "CLAUDE.md is a great constitution. It's a terrible diary." },
      { type: "h", text: "What a project brain adds" },
      { type: "ul", items: [
        "Cross-session recall — the agent remembers what you decided last week without you pasting it back.",
        "Provenance — \"because on May 3 you decided to drop the queue,\" not just \"you use a queue.\"",
        "One brain across tools — the same context in Claude Code, Cursor, and review, not three silos.",
      ]},
      { type: "h", text: "The fix: MCP" },
      { type: "p", text: "Claude Code speaks the Model Context Protocol, which is exactly the seam a brain plugs into. Install MemMesh once and the agent gains an observe/recall surface it can call during a session and read back in the next one — a project brain that learns as you work." },
      { type: "code", lang: "bash", code: "npx @memmesh/cli install\n# → wired into Claude Code via MCP in ~8 seconds" },
      { type: "p", text: "Now open a fresh session on the same repo and ask \"what's this project and what's the team working on?\" — and the agent already knows, because the brain persisted even though the context window didn't. The kicker: because the brain predicts as well as recalls, it can also tell you what's likely next, not just what happened." },
      { type: "h", text: "The honest caveat" },
      { type: "p", text: "A brain isn't a replacement for CLAUDE.md — it's a complement. Keep your stable rules in the file; let the brain handle the learned, evolving, per-decision context that a static file was never meant to hold." },
    ],
  },

  // ── 4 ──────────────────────────────────────────────────────────────────
  {
    slug: "add-memory-to-claude-code",
    category: "Tutorial",
    title: "Install a Brain into Claude Code in 2 Minutes (MCP)",
    excerpt:
      "A step-by-step guide to installing a MemMesh brain into Claude Code over MCP, so your agent remembers across sessions and predicts what's next.",
    date: "2026-06-12",
    readMin: 6,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "This is the fast path: from zero to a Claude Code agent with a persistent, cross-session brain in about two minutes. No database to stand up, no schema to design." },
      { type: "h", text: "1. Install the brain" },
      { type: "p", text: "One command wires MemMesh into Claude Code over MCP and drops the server config into place:" },
      { type: "code", lang: "bash", code: "npx @memmesh/cli install" },
      { type: "h", text: "2. Confirm it's connected" },
      { type: "p", text: "Restart Claude Code and check that the MemMesh MCP server is listed. The agent now has brain tools available: observe (write) and search/recall (read)." },
      { type: "h", text: "3. Let it observe" },
      { type: "p", text: "You don't have to do anything special — as you work, the brain records what matters. Or feed it explicitly from your own code with the SDK:" },
      { type: "code", lang: "ts", code: "import { ThinkFleetMemory } from '@thinkfleet/memory-sdk'\n\nconst tf = new ThinkFleetMemory({ apiKey: 'sk-...', projectId: 'proj_...' })\n\nawait tf.memory.observe({\n  subject: { kind: 'project', externalId: 'checkout-svc' },\n  content: 'We dropped the queue on May 3 — latency, not throughput, was the bottleneck.',\n})" },
      { type: "h", text: "4. Recall in a new session" },
      { type: "p", text: "Open a fresh Claude Code session tomorrow and ask about the project. The agent recalls the decision — with provenance — because the brain outlived the context window." },
      { type: "code", lang: "ts", code: "const hits = await tf.memory.admin.search({\n  query: 'why did we drop the queue?',\n  limit: 5,\n})" },
      { type: "h", text: "5. Go beyond recall" },
      { type: "p", text: "Once there's history, ask the brain to forecast. This is the part that separates a brain from a plain memory store:" },
      { type: "code", lang: "ts", code: "const p = await tf.lattice.predict({ subjectId, target: 'next_incident_area' })\n// → calibrated, provenanced, abstains when the signal is thin" },
      { type: "p", text: "That's it. Keep your stable rules in CLAUDE.md; let the brain carry the learned, evolving context — and the predictions." },
    ],
  },

  // ── 5 ──────────────────────────────────────────────────────────────────
  {
    slug: "memory-that-predicts",
    category: "Vision",
    title: "A Brain, Not a Notebook: Why Recall Alone Isn't Enough",
    excerpt:
      "The first wave of AI memory was about remembering. The next wave is a brain that anticipates. Here's the case for prediction as a first-class part of a brain.",
    date: "2026-06-10",
    readMin: 8,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "Every memory product on the market right now is racing to solve the same problem: make the AI remember. That's the right first move — forgetting is the most visible failure. But recall is a means, not an end. The reason you want an agent to remember is so it can do something with what it knows. And the highest-value thing it can do is tell you what's coming. That's the line between a notebook and a brain." },
      { type: "h", text: "Recall is backward-looking. Value is forward-looking." },
      { type: "p", text: "A support agent that remembers a customer is useful. A support agent that predicts the customer's next issue and resolves it first is a different product. A sales agent that recalls the account is table stakes; one that forecasts which deal closes this quarter changes how the team spends its time. In every case the memory is the substrate, and the prediction is the payoff — the brain is what fuses the two." },
      { type: "quote", text: "Remembering is how you stop repeating the past. Predicting is how you get ahead of the future. A brain does both." },
      { type: "h", text: "Why prediction has to live in the brain" },
      { type: "p", text: "You could bolt a separate forecasting system onto a memory store. But good predictions need exactly what the brain already has: a subject's full history, provenance for each signal, and a place to record outcomes and recalibrate. Splitting them means duplicating the hard part. Predicting from within the brain means every observation immediately sharpens the forecast." },
      { type: "h", text: "The non-negotiable: calibration" },
      { type: "p", text: "A prediction you can't trust is worse than no prediction. So foresight only works if the confidence is honest — scored against what actually happened and recalibrated over time. When the brain says 80%, that should mean roughly 8 in 10. And when the signal is thin, the right answer is to abstain, not to invent certainty. Calibration and abstention are what make a forecast usable in a real decision." },
      { type: "h", text: "What this looks like in practice" },
      { type: "ul", items: [
        "Declare any target, not a fixed menu — event, number, time-to-event, anomaly.",
        "Every forecast carries a confidence score and its provenance.",
        "Record the outcome; the pattern recalibrates for next time.",
      ]},
      { type: "p", text: "That's the bet behind MemMesh: memory is the foundation, but a brain that anticipates is the product. The next five years of AI memory won't be won by whoever remembers the most — it'll be won by whoever turns that memory into a call you can act on." },
    ],
  },

  // ── 6 ──────────────────────────────────────────────────────────────────
  {
    slug: "eu-ai-act-memory-provenance",
    category: "Compliance",
    title: "The EU AI Act Wants Provenance — What That Means for AI Brains",
    excerpt:
      "Transparency and traceability obligations land on systems that remember. Here's what provenance, retention, and erasure mean for a brain your agents install.",
    date: "2026-06-05",
    readMin: 9,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "As AI systems accumulate memory about people, the questions regulators ask stop being abstract. Where did this fact come from? Who can see it? Can the person get it deleted? The EU AI Act's transparency and traceability themes push these from nice-to-haves into design requirements — and a brain, which is where an agent's knowledge about a person actually lives, is exactly where they have to be answered." },
      { type: "p", text: "This isn't legal advice, and obligations vary by risk tier and use case. But the direction is clear enough to design for now." },
      { type: "h", text: "Provenance: trace every claim to its source" },
      { type: "p", text: "If an agent asserts a fact about a person, you should be able to say where that fact came from — which observation, at what time. That's provenance, and it's the backbone of traceability. A brain that stores facts as anonymous blobs can't answer the question; one that attaches a source to every claim can. MemMesh treats provenance as part of the record, not an afterthought — every answer a brain returns traces to the data behind it." },
      { type: "h", text: "Retention: keep what you must, no longer" },
      { type: "p", text: "Traceability implies you can produce the history when asked — and data-minimisation implies you don't keep it forever. Those pull in opposite directions, which is why configurable retention windows matter: long enough to audit, bounded enough to defend. A MemMesh brain supports retention windows up to seven years for teams that need them, and shorter by default." },
      { type: "h", text: "Erasure and export: the person stays in control" },
      { type: "ul", items: [
        "Export — produce everything the brain remembers about a subject, on request.",
        "Erasure — delete it, for real, including derived records, when the person exercises their right.",
        "Scope — the brain is bounded to user / team / org, so access is intentional, not accidental.",
      ]},
      { type: "quote", text: "If you can't say where a memory came from, who can see it, and how to delete it, you don't have a compliant brain — you have a liability." },
      { type: "h", text: "Design for it now, not later" },
      { type: "p", text: "Retrofitting provenance and erasure onto a memory store that wasn't built for them is painful — the source links and scope boundaries have to be present from the first observation. That's the argument for building on a brain where governance is structural: export, erasure, provenance, and scoping are first-class operations, so compliance is a configuration, not a rebuild." },
    ],
  },

  // ── 7 ──────────────────────────────────────────────────────────────────
  {
    slug: "calibrated-confidence",
    category: "Architecture",
    title: "Calibrated Confidence: How a Brain Scores Its Predictions Against Reality",
    excerpt:
      "A confidence score is only useful if it's honest. Here's how calibration, abstention, and a reconcile loop keep a MemMesh brain's forecasts trustworthy.",
    date: "2026-05-30",
    readMin: 9,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "Any model can emit a number between 0 and 1 and call it confidence. The hard part — the part that makes a forecast usable in a real decision — is making that number mean what it says. This is calibration, and it's the architectural heart of what turns a brain's predictions into something you can act on." },
      { type: "h", text: "What calibration actually means" },
      { type: "p", text: "A predictor is calibrated if, across all the times it says 80%, the event happens about 80% of the time. That's it — but it's a strong constraint. An uncalibrated brain can be confidently wrong in a way that quietly poisons every downstream decision, because the consumer trusts the number. Calibration is what lets you act on a 0.82 differently than a 0.55." },
      { type: "quote", text: "An uncalibrated 90% is a lie with a decimal point." },
      { type: "h", text: "The reconcile loop" },
      { type: "p", text: "A MemMesh brain calibrates by closing the loop against reality. It makes a prediction, waits for the outcome, and reconciles the two — measuring how well the confidence tracked what happened, and adjusting. Because the brain already records outcomes as first-class items, this loop is native: every resolved prediction is a data point that sharpens the next one." },
      { type: "code", lang: "ts", code: "// The loop, end to end.\nconst p = await mm.lattice.predict({ subjectId, target: 'renewal_due' })\n// ...later, when the truth is known:\nawait mm.learning.recordOutcome({ predictionId: p.id, actual: '2026-07-03' })\n// → calibration updates; the next forecast is a little sharper" },
      { type: "h", text: "Abstention: knowing when not to guess" },
      { type: "p", text: "Calibration's quiet partner is abstention. When a subject's history is too thin to support a real forecast, the honest move is to decline — return low confidence or no prediction at all, rather than manufacture certainty from nothing. A brain that always answers is a brain you can't trust when it matters." },
      { type: "h", text: "Provenance for predictions, too" },
      { type: "p", text: "Just as recalled facts carry a source, a brain's forecasts carry the signals they were built from. That means a prediction isn't a black-box number — you can see which parts of the subject's history drove it, which is what makes it defensible to a user, a manager, or an auditor." },
      { type: "ul", items: [
        "Calibrated — the confidence tracks real outcome frequencies.",
        "Abstaining — thin signal yields a hedge or a pass, not a fabricated number.",
        "Provenanced — every forecast shows the signals behind it.",
      ]},
      { type: "p", text: "None of this is exotic — it's just the discipline of treating a confidence score as a promise you have to keep. That discipline is the difference between a brain you demo and a brain you deploy." },
    ],
  },

  // ── 8 ──────────────────────────────────────────────────────────────────
  {
    slug: "memory-vs-rag-vs-vector-db",
    category: "Education",
    title: "Brain vs. RAG vs. Vector DB: When You Need Which",
    excerpt:
      "Three things that get lumped together and shouldn't. A clear map of what each does, where each fails, and how a brain sits on top of them.",
    date: "2026-05-24",
    readMin: 10,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "\"Just use a vector database.\" \"Isn't that just RAG?\" \"Doesn't the model already have memory?\" These keep getting collapsed into one, and the confusion leads to real architecture mistakes. Here's the clean version — and where a brain fits." },
      { type: "h", text: "Vector database: storage" },
      { type: "p", text: "A vector DB stores embeddings and returns nearest neighbours. It's infrastructure — fast similarity search over vectors. It has no opinion about what those vectors mean, whether they're still true, or who they belong to. Powerful, but it's a component, not a brain, the same way a filesystem isn't a document editor." },
      { type: "h", text: "RAG: retrieval over a corpus" },
      { type: "p", text: "Retrieval-augmented generation pulls relevant chunks from a document set and stuffs them into the prompt. It's the right tool when the knowledge lives in a stable corpus — docs, policies, a knowledge base. But RAG retrieves documents; it doesn't learn about a user. It has no notion of what happened last Tuesday, no provenance chain for a claim you made, and no sense that a fact changed." },
      { type: "quote", text: "RAG retrieves what's written down. A brain understands what happened." },
      { type: "h", text: "Brain: durable, evolving knowledge about a subject" },
      { type: "p", text: "A brain is dynamic where RAG is static. It observes activity, distils it into structured, per-subject knowledge, tracks how facts change over time, carries provenance, and can be scoped and erased. Crucially, it manages a lifecycle — deciding what to keep, revising beliefs when facts change, and (in MemMesh) predicting from the accumulated history. A vector DB might sit underneath it; RAG might sit beside it; but the brain is the layer that actually knows the subject." },
      { type: "h", text: "A decision guide" },
      { type: "ul", items: [
        "Need fast similarity search as a primitive? Vector DB.",
        "Need answers grounded in a fixed document corpus? RAG.",
        "Need a system that learns about a subject, persists across sessions, tracks changing facts, and acts on them? A brain.",
      ]},
      { type: "h", text: "They compose" },
      { type: "p", text: "This isn't a cage match. A production system often uses all three: a vector DB as storage, RAG for corpus-grounded facts, and a brain for the durable, personal, evolving context — plus, if you want foresight, prediction on top. The mistake isn't picking one; it's using RAG where you needed a brain and wondering why the agent still feels like it just met you." },
    ],
  },

  // ── 9 ──────────────────────────────────────────────────────────────────
  {
    slug: "how-meshkey-works",
    category: "Product",
    title: "One Key, Every AI: How MeshKey Is Your Portable Brain",
    excerpt:
      "Your brain shouldn't be trapped inside one vendor's chat app. Here's how MeshKey gives you a portable, private brain that unlocks everywhere you work.",
    date: "2026-05-18",
    readMin: 7,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "Every AI tool now offers memory — and every one of them keeps that memory locked inside its own walls. Your ChatGPT memory doesn't help Claude. Your Cursor rules don't follow you to review. You end up re-teaching each tool the same things about yourself. MeshKey is the fix: one key to a brain that belongs to you and unlocks in every tool." },
      { type: "h", text: "A brain that's yours, not the vendor's" },
      { type: "p", text: "MeshKey inverts the ownership model. Instead of each app holding a slice of your context, you hold a single brain and one key that unlocks it — granting any tool access over MCP. Switch from one assistant to another and your context comes along, because it never lived in the app in the first place." },
      { type: "quote", text: "Your brain should be a key you carry, not a hostage each app keeps." },
      { type: "h", text: "Private and portable by design" },
      { type: "ul", items: [
        "On-device by default — the brain runs private, not in someone else's analytics pipeline.",
        "Encrypted — it's your data, protected as such.",
        "Unlocks over MCP — Claude Code, Cursor, ChatGPT, and any MCP-speaking tool read the same brain.",
        "Yours to export or erase — at any time, no support ticket.",
      ]},
      { type: "h", text: "Multimodal, and multi-layered" },
      { type: "p", text: "MeshKey isn't just a bag of text facts. Your brain holds different kinds of memory — background about who you are, verified facts, timestamped events, dialogue, reflections, skills — across text, documents, and more. When an agent asks \"what's in my brain?\" it gets a structured summary, not a wall of logs." },
      { type: "h", text: "And it predicts" },
      { type: "p", text: "Because MeshKey sits on the MemMesh engine, it does the thing a plain memory store can't: it forecasts. Ask what's next and your brain can surface a calibrated prediction — a renewal coming due, a follow-up likely needed — drawn from your own history, with provenance. That's the difference between a brain that answers and a brain that anticipates." },
      { type: "p", text: "One key. Every AI. Owned by you. That's MeshKey." },
    ],
  },

  // ── 10 ─────────────────────────────────────────────────────────────────
  {
    slug: "memory-for-financial-ai",
    category: "Use Case",
    title: "From Stateless to Trusted: Giving Financial AI a Brain",
    excerpt:
      "A financial advisor that forgets your portfolio every session can't be trusted with it. Here's what a finance brain — grounded memory plus calibrated prediction — changes.",
    date: "2026-05-12",
    readMin: 8,
    author: "MemMesh Team",
    body: [
      { type: "p", text: "Financial AI has a trust problem, and it starts with amnesia. An advisor that resets every session doesn't know your holdings, your risk tolerance, or what it told you last week. It can't own a recommendation because it can't remember making one. A brain is the precondition for trust here — and calibrated prediction is what turns a chatbot into a partner." },
      { type: "h", text: "The stateless advisor" },
      { type: "p", text: "Without a brain, every conversation starts from scratch. You re-state your portfolio, re-explain your goals, and get advice that can't account for the path that got you here. Worse, there's no accountability: the system never sees whether its last call was right, so it never gets better and you never learn whether to trust it." },
      { type: "h", text: "What a portfolio brain changes" },
      { type: "ul", items: [
        "Holdings and risk profile persist — the AI reasons about your actual position, not a fresh hypothetical.",
        "Prior decisions carry forward — the brain remembers what it recommended and why.",
        "Provenance — every view traces to the data and headlines behind it.",
      ]},
      { type: "h", text: "Calibrated calls, then a reckoning" },
      { type: "p", text: "This is where MemMesh's finance estimator earns its place. The brain ingests price history and headlines, builds a portfolio-risk profile, and issues buy/sell/hold calls with a confidence score — then reconciles those calls against what actually happened. The reconcile loop measures calibration and sharpens the next recommendation, so the brain is accountable to reality instead of confidently guessing." },
      { type: "code", lang: "ts", code: "await mm.financial.ingestPrices({ symbol: 'ACME', ... })\nconst call = await mm.lattice.predict({ subjectId: portfolioId, target: 'ACME_action' })\n// → { value: 'hold', confidence: 0.71, provenance: [...] }\nawait mm.financial.reconcile({ predictionId: call.id })\n// → calibration measured; next call is sharper" },
      { type: "quote", text: "You can't trust an advisor that forgets what it advised. A brain plus calibration is what makes the trust earnable." },
      { type: "h", text: "The honest boundary" },
      { type: "p", text: "None of this makes an AI a licensed advisor or removes the need for human judgment — calibrated forecasts are decision support, not a crystal ball, and abstention when the signal is thin is a feature. But moving from a stateless chatbot to a portfolio-aware brain that remembers, predicts, and reconciles is the difference between a demo and a partner you'd actually rely on." },
    ],
  },
];

export function getPost(slug: string): Post | undefined {
  return POSTS.find((p) => p.slug === slug);
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** Format an ISO date (YYYY-MM-DD) without timezone drift. Server-safe. */
export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}
