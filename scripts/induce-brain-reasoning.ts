/**
 * Brain reasoning inducer — give a seeded brain its REASONING layer.
 *
 * `seed-brain.ts` fills a brain with flat *facts* (`type: 'fact'`). That makes a
 * cheap model *know* more, but not *reason* better. The moat is the reasoning
 * memory — procedures, checklists, decompositions — which the engine renders as
 * step-by-step traces through `build_context`. This script synthesizes that
 * layer for a domain with a single LLM pass and POSTs it as
 * `procedure`/`checklist`/`decomposition` memory items, so a seeded brain
 * actually exercises the thesis (cheap model + specialized brain competes).
 *
 * It talks only to the public SaaS REST API + an OpenAI-compatible chat endpoint
 * — no engine internals, mirroring seed-brain.ts. The induced items are the
 * LLM-driven, corpus-agnostic cousin of consolidation-as-induction (engine #147);
 * a human should review them in the console (Procedures/Checklists/Decompositions
 * pages) before a brain is published.
 *
 * Usage:
 *   OPENAI_API_KEY=... npx tsx scripts/induce-brain-reasoning.ts \
 *     --base-url=http://localhost:3000 \
 *     --project-id=<brain's dedicated project id> \
 *     --token=<API token with memory:write> \
 *     --domain="SEC financial-statement analysis" \
 *     --count=12 [--model=gpt-4o] [--from-facts] [--dry-run] \
 *     [--persona=trader|advisor|analyst]
 *
 * Env fallbacks: SEED_BRAIN_BASE_URL / SEED_BRAIN_PROJECT_ID / SEED_BRAIN_TOKEN.
 * LLM: OPENAI_API_KEY (+ optional LLM_BASE_URL to point at LiteLLM/Ollama).
 * --from-facts samples the brain's existing facts so the reasoning is grounded
 * in what the brain actually contains. --dry-run prints the items, writes nothing.
 *
 * --persona layers ROLE-SPECIFIC reasoning onto a finance brain so its procedures
 * mirror how that professional actually thinks (issue #193). Omit it and the
 * generic expert behavior is byte-for-byte unchanged. Personas:
 *   - trader:  swing/position-trade evaluation, earnings-play risk, momentum vs
 *              mean-reversion screens, technical + fundamental combined.
 *   - advisor: fiduciary financial-health / long-term-hold assessment, allocation,
 *              rebalancing, retirement readiness, tax-aware strategies — framed as
 *              EDUCATION, never a signal.
 *   - analyst: fundamental deep-dive / valuation (DCF inputs, comps, margin/growth).
 * Under any persona every induced item carries a
 * "Reference/education only — NOT investment advice." note — enforced in the prompt
 * AND post-processed onto content + metadata. Personas GENERATE general methods
 * grounded in the brain's SEC facts; they never fabricate specific numbers, they
 * point at where each figure lives in the filings / market data.
 *
 * To layer BOTH a trader's and an advisor's reasoning into one brain, run the
 * script twice against the same --project-id (once --persona=trader, once
 * --persona=advisor); the items accumulate. The CI workflow (seed-brain.yml)
 * exposes a matching `persona` input.
 */

/** Role personas that reshape induction. '' = the generic expert (default, unchanged). */
type Persona = 'trader' | 'advisor' | 'analyst'

type Args = {
    baseUrl: string
    projectId: string
    token: string
    domain: string
    count: number
    model: string
    llmBaseUrl: string
    fromFacts: boolean
    dryRun: boolean
    persona: Persona | ''
}

/** Shape POST /memory/bulk expects (CreateMemoryItemRequest). */
type SeedItem = {
    type: 'procedure' | 'checklist' | 'decomposition'
    content: string
    category?: string
    importance?: number
    source: string
    scope: string
    metadata?: Record<string, unknown>
}

// ─── Reasoning metadata shapes + renderers ───────────────────────────────
// Inlined (not imported) so the script runs standalone like seed-brain.ts.
// Kept byte-identical to @activepieces/shared render{Procedure,Checklist,
// Decomposition}Content and the engine's memory_core renderers.

type ProcedureStep = { text: string, pitfall?: string }
type ProceduralMemoryMetadata = {
    goal: string
    whenToUse?: string
    steps: ProcedureStep[]
    failureModes?: string[]
}
type ChecklistCheck = { text: string, rationale?: string }
type ChecklistMemoryMetadata = {
    purpose: string
    whenToUse?: string
    checks: ChecklistCheck[]
}
type SubProblem = { text: string, hint?: string }
type DecompositionMemoryMetadata = {
    goal: string
    whenToUse?: string
    subProblems: SubProblem[]
    synthesis?: string
}

function renderProcedure(meta: ProceduralMemoryMetadata): string {
    const lines: string[] = [`Goal: ${meta.goal.trim()}`]
    if (meta.whenToUse?.trim()) lines.push(`When: ${meta.whenToUse.trim()}`)
    lines.push('Steps:')
    meta.steps.forEach((s, i) => {
        const p = s.pitfall?.trim() ? ` (watch out: ${s.pitfall.trim()})` : ''
        lines.push(`${i + 1}. ${s.text.trim()}${p}`)
    })
    const f = (meta.failureModes ?? []).map((x) => x.trim()).filter(Boolean)
    if (f.length) {
        lines.push('Avoid:')
        f.forEach((x) => lines.push(`- ${x}`))
    }
    return lines.join('\n')
}

function renderChecklist(meta: ChecklistMemoryMetadata): string {
    const lines: string[] = [`Verify: ${meta.purpose.trim()}`]
    if (meta.whenToUse?.trim()) lines.push(`When: ${meta.whenToUse.trim()}`)
    lines.push('Checks:')
    meta.checks.forEach((c, i) => {
        const w = c.rationale?.trim() ? ` (because: ${c.rationale.trim()})` : ''
        lines.push(`${i + 1}. ${c.text.trim()}${w}`)
    })
    return lines.join('\n')
}

function renderDecomposition(meta: DecompositionMemoryMetadata): string {
    const lines: string[] = [`Decomposition — ${meta.goal.trim()}`]
    if (meta.whenToUse?.trim()) lines.push(`When: ${meta.whenToUse.trim()}`)
    lines.push('Break it down:')
    meta.subProblems
        .filter((s) => s.text.trim())
        .forEach((s, i) => {
            const h = s.hint?.trim() ? ` (${s.hint.trim()})` : ''
            lines.push(`${i + 1}. ${s.text.trim()}${h}`)
        })
    if (meta.synthesis?.trim()) lines.push(`Then: ${meta.synthesis.trim()}`)
    return lines.join('\n')
}

// ─── LLM induction ───────────────────────────────────────────────────────

const SYSTEM_PROMPT =
    'You are a senior domain expert building the REASONING layer of a specialized ' +
    'knowledge base. Given a domain (and optionally sample facts from it), you ' +
    'produce reusable reasoning memories that let a small model reason like an ' +
    'expert on this domain — NOT more facts. Three kinds:\n' +
    '- "procedure": how to DO a recurring task (goal, ordered steps, per-step ' +
    'pitfalls, failure modes).\n' +
    '- "checklist": what to VERIFY before trusting an answer (purpose, checks with ' +
    'a rationale each).\n' +
    '- "decomposition": how to BREAK DOWN a class of question (goal, ordered ' +
    'sub-problems with a hint each, a synthesis rule).\n' +
    'Return STRICT JSON only: {"items":[ ... ]}. Each item is one of:\n' +
    '{"type":"procedure","goal":"...","whenToUse":"...","steps":[{"text":"...",' +
    '"pitfall":"..."}],"failureModes":["..."]}\n' +
    '{"type":"checklist","purpose":"...","whenToUse":"...","checks":[{"text":"...",' +
    '"rationale":"..."}]}\n' +
    '{"type":"decomposition","goal":"...","whenToUse":"...","subProblems":[{"text":' +
    '"...","hint":"..."}],"synthesis":"..."}\n' +
    'Make each memory genuinely reusable across many questions in the domain, ' +
    'specific enough to be actionable, and grounded in real domain practice. Aim ' +
    'for a mix of all three kinds.'

// ─── Personas (issue #193) ───────────────────────────────────────────────
// A persona appends a ROLE block to the system prompt so the LLM induces
// procedures/checklists/decompositions the way that professional actually
// reasons over the brain's SEC facts. Without --persona none of this is used
// and induction is byte-for-byte identical to before.
//
// The user-visible disclaimer text. Enforced two ways: the prompt asks for it
// (PERSONA_COMPLIANCE), and post-processing stamps it onto every item's content
// + metadata (stampDisclaimer) so an item can never ship without it.
const PERSONA_DISCLAIMER = 'Reference/education only — NOT investment advice.'

// Shared compliance + grounding rail applied to EVERY persona. Two jobs:
//  1. Keep the brain on the right side of the line — reusable EDUCATION methods,
//     never buy/sell/hold calls on a specific name.
//  2. Forbid fabricated figures: the SEC facts are the ground truth; a procedure
//     says WHERE to read a number, it does not invent one.
const PERSONA_COMPLIANCE =
    'COMPLIANCE & GROUNDING (mandatory):\n' +
    '- You are writing reusable REASONING METHODS for education, NOT recommendations. ' +
    'Never tell the reader to buy, sell, or hold a specific security; teach the method ' +
    'they apply themselves.\n' +
    '- Do NOT invent specific prices, ratios, multiples, or dollar figures. The brain ' +
    'already holds the facts — every step must reference WHERE the figure comes from ' +
    '(a 10-K/10-Q line item, the cash-flow statement, market/price data) rather than ' +
    'stating a made-up value.\n' +
    `- Every item MUST carry the note "${PERSONA_DISCLAIMER}" — put it in the item's ` +
    'failureModes (procedure), a check rationale (checklist), or the synthesis ' +
    '(decomposition). Items without it are rejected.'

// TRADER — a discretionary swing/position trader's playbook.
const TRADER_PROMPT =
    'ROLE: Adopt the persona of a professional discretionary TRADER evaluating ' +
    'swing/position trades (days-to-months holds). Induce the reasoning a trader ' +
    'actually runs, e.g.:\n' +
    '- A procedure to evaluate a swing/position trade end-to-end: establish the trend ' +
    '(higher-highs/higher-lows, moving-average stack/slope), confirm participation with ' +
    'VOLUME, mark support/resistance and prior swing points, check the CATALYST calendar ' +
    '(earnings, guidance, 8-K events), compute RISK/REWARD from entry vs stop vs target, ' +
    'SIZE the position from account-risk % and stop distance, and place the STOP beyond ' +
    'structure (not on a round number).\n' +
    '- An earnings-play RISK checklist: implied move vs historical move, cut size for the ' +
    'binary event, never hold full size into the print, gap risk that jumps stops.\n' +
    '- MOMENTUM vs MEAN-REVERSION screens: when to trend-follow (strong/expanding range, ' +
    'fresh breakout on rising volume) vs fade extremes (overbought/oversold into a level ' +
    'with no catalyst).\n' +
    '- A decomposition for COMBINING a technical setup with the fundamental picture from ' +
    'the filings (does the balance-sheet / cash-flow story support the thesis, or is it a ' +
    'crowded momentum name with deteriorating fundamentals?).\n' +
    'Procedures must be ACTIONABLE and stepwise, and each step needs a concrete "watch ' +
    'out" pitfall (over-leverage, moving stops down, chasing extended moves, ignoring the ' +
    'catalyst calendar, mistaking a volume spike for accumulation).'

// ADVISOR — a fiduciary planner educating a long-term investor (no signals).
const ADVISOR_PROMPT =
    'ROLE: Adopt the persona of a fiduciary FINANCIAL ADVISOR / planner educating a ' +
    'long-term investor. You give EDUCATION and frameworks, never trade signals; ' +
    'suitability always depends on the individual. Induce reasoning such as:\n' +
    "- A procedure to assess a company's FINANCIAL HEALTH for a long-term hold: liquidity " +
    '(current & quick ratio), leverage (debt-to-equity, interest coverage), profitability ' +
    'TRENDS (margins, ROE across multiple years — not one quarter), cash-flow QUALITY ' +
    '(operating cash flow vs net income, free cash flow), and DIVIDEND sustainability ' +
    '(payout ratio vs FCF, coverage, history).\n' +
    '- PORTFOLIO ALLOCATION by risk tolerance AND time horizon (equity/bond/cash split, ' +
    'diversification across sectors, glide path as the horizon shortens).\n' +
    '- A REBALANCING procedure (drift bands, tax-lot awareness, rebalance with new ' +
    'contributions/cash flows before selling).\n' +
    '- A RETIREMENT-READINESS decomposition (income need, sustainable withdrawal rate, ' +
    'sequence-of-returns risk, longevity, guaranteed vs variable income sources).\n' +
    '- TAX-AWARE strategies as education (tax-loss harvesting and the wash-sale rule, ' +
    'asset location across taxable / tax-deferred / Roth, long-term holding periods).\n' +
    "Each step's pitfall should flag a common planning mistake (chasing yield, ignoring " +
    'taxes/fees, recency bias, judging a business on a single quarter, forgetting ' +
    'sequence risk near retirement).'

// ANALYST — a brief bonus: equity research / valuation deep-dive.
const ANALYST_PROMPT =
    'ROLE: Adopt the persona of an equity RESEARCH ANALYST doing a fundamental ' +
    'deep-dive / valuation. Induce a concise set of reasoning memories: a DCF-INPUT ' +
    'checklist (revenue-growth assumptions, margin path, reinvestment/capex, WACC, ' +
    'terminal growth — sanity-checking each against the history in the filings), a ' +
    'COMPARABLE-COMPANIES procedure (choose the peer set, normalize multiples such as ' +
    'EV/EBITDA, P/E, P/S, adjust for growth and margins), and a MARGIN/GROWTH-TREND ' +
    'decomposition. Reference where each input lives in the 10-K/10-Q; do not fabricate ' +
    'figures.'

const PERSONA_PROMPTS: Record<Persona, string> = {
    trader: TRADER_PROMPT,
    advisor: ADVISOR_PROMPT,
    analyst: ANALYST_PROMPT,
}

/** System prompt for a run: generic (unchanged) or generic + role + compliance rail. */
function systemPromptFor(persona: Persona | ''): string {
    if (!persona) return SYSTEM_PROMPT
    return `${SYSTEM_PROMPT}\n\n${PERSONA_PROMPTS[persona]}\n\n${PERSONA_COMPLIANCE}`
}

/**
 * Guarantee the disclaimer is present on a persona-induced item, in BOTH content
 * and metadata, regardless of whether the LLM complied. Idempotent. Never applied
 * for the generic (no-persona) run, so default output is untouched.
 */
function stampDisclaimer(seed: SeedItem, persona: Persona): SeedItem {
    const has = seed.content.includes('NOT investment advice')
    const content = has ? seed.content : `${seed.content}\n\nNote: ${PERSONA_DISCLAIMER}`
    return {
        ...seed,
        content,
        metadata: { ...(seed.metadata ?? {}), persona, disclaimer: PERSONA_DISCLAIMER },
    }
}

type InducedItem = {
    type: 'procedure' | 'checklist' | 'decomposition'
    [k: string]: unknown
}

async function induce(args: Args, facts: string[]): Promise<InducedItem[]> {
    const grounding = facts.length
        ? `\n\nSample facts already in this brain (ground the reasoning in these):\n` +
          facts.slice(0, 40).map((f) => `- ${f}`).join('\n')
        : ''
    // Persona note steers the *content* toward the role's questions; the role
    // block + compliance rail already live in the system prompt. Empty persona
    // ⇒ empty suffix ⇒ the user message is identical to the original.
    const personaNote = args.persona
        ? `\n\nWrite these as a ${args.persona.toUpperCase()} would reason. Cover the ` +
          "role's core tasks described in the system prompt, and include the required " +
          `"${PERSONA_DISCLAIMER}" note in each item.`
        : ''
    const user =
        `Domain: ${args.domain}\n\nProduce ${args.count} reasoning memories (a mix ` +
        `of procedure, checklist, and decomposition) for this domain.${grounding}${personaNote}`

    const res = await fetch(`${args.llmBaseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${process.env.OPENAI_API_KEY ?? process.env.LLM_API_KEY ?? ''}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            model: args.model,
            messages: [
                { role: 'system', content: systemPromptFor(args.persona) },
                { role: 'user', content: user },
            ],
            temperature: 0.3,
            response_format: { type: 'json_object' },
        }),
    })
    if (!res.ok) fail(`LLM call failed: ${res.status} ${await res.text()}`)
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const raw = body.choices?.[0]?.message?.content ?? '{}'
    let parsed: { items?: InducedItem[] }
    try {
        parsed = JSON.parse(raw)
    } catch {
        fail(`LLM did not return JSON: ${raw.slice(0, 400)}`)
    }
    return parsed.items ?? []
}

/** Turn one induced item into a SeedItem, rendering content from its metadata.
 * Returns null when the item is malformed (skipped, not fatal). */
function toSeedItem(it: InducedItem): SeedItem | null {
    if (it.type === 'procedure') {
        const meta = it as unknown as ProceduralMemoryMetadata & { type: string }
        if (!meta.goal?.trim() || !Array.isArray(meta.steps) || meta.steps.length === 0) return null
        const metadata: ProceduralMemoryMetadata = {
            goal: meta.goal.trim(),
            whenToUse: meta.whenToUse?.trim() || undefined,
            steps: meta.steps
                .filter((s) => s?.text?.trim())
                .map((s) => ({ text: s.text.trim(), pitfall: s.pitfall?.trim() || undefined })),
            failureModes: (meta.failureModes ?? []).map((f) => f.trim()).filter(Boolean),
        }
        if (metadata.steps.length === 0) return null
        return item('procedure', renderProcedure(metadata), metadata)
    }
    if (it.type === 'checklist') {
        const meta = it as unknown as ChecklistMemoryMetadata & { type: string }
        if (!meta.purpose?.trim() || !Array.isArray(meta.checks) || meta.checks.length === 0) return null
        const metadata: ChecklistMemoryMetadata = {
            purpose: meta.purpose.trim(),
            whenToUse: meta.whenToUse?.trim() || undefined,
            checks: meta.checks
                .filter((c) => c?.text?.trim())
                .map((c) => ({ text: c.text.trim(), rationale: c.rationale?.trim() || undefined })),
        }
        if (metadata.checks.length === 0) return null
        return item('checklist', renderChecklist(metadata), metadata)
    }
    if (it.type === 'decomposition') {
        const meta = it as unknown as DecompositionMemoryMetadata & { type: string }
        if (!meta.goal?.trim() || !Array.isArray(meta.subProblems) || meta.subProblems.length === 0) {
            return null
        }
        const metadata: DecompositionMemoryMetadata = {
            goal: meta.goal.trim(),
            whenToUse: meta.whenToUse?.trim() || undefined,
            subProblems: meta.subProblems
                .filter((s) => s?.text?.trim())
                .map((s) => ({ text: s.text.trim(), hint: s.hint?.trim() || undefined })),
            synthesis: meta.synthesis?.trim() || undefined,
        }
        if (metadata.subProblems.length === 0) return null
        return item('decomposition', renderDecomposition(metadata), metadata)
    }
    return null
}

function item(
    type: SeedItem['type'],
    content: string,
    metadata: Record<string, unknown>,
): SeedItem {
    return {
        type,
        content,
        // admin_created lands CONFIRMED at confidence 1.0, same as seed-brain facts.
        source: 'admin_created',
        scope: 'project',
        importance: 7,
        metadata,
    }
}

// ─── SaaS REST helpers (mirror seed-brain.ts) ────────────────────────────

async function sampleFacts(args: Args): Promise<string[]> {
    try {
        const rows = await apiCall<{ content?: string }[]>(
            args,
            'GET',
            `/v1/projects/${args.projectId}/admin/memory?type=fact&limit=40`,
        )
        return (rows ?? []).map((r) => r.content ?? '').filter(Boolean)
    } catch (e) {
        log(`(could not sample facts: ${(e as Error).message} — inducing from domain only)`)
        return []
    }
}

async function bulkIngest(args: Args, items: SeedItem[]): Promise<unknown> {
    return apiCall(args, 'POST', `/v1/projects/${args.projectId}/memory/bulk`, { items })
}

async function apiCall<T = unknown>(
    args: Args,
    method: string,
    path: string,
    body?: unknown,
): Promise<T> {
    const res = await fetch(`${args.baseUrl}${path}`, {
        method,
        headers: { 'Authorization': `Bearer ${args.token}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) fail(`${method} ${path} → ${res.status} ${await res.text()}`)
    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as T
}

// ─── main ────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
    const args = parseArgs()

    const facts = args.fromFacts ? await sampleFacts(args) : []
    if (args.fromFacts) log(`grounding on ${facts.length} sampled facts`)

    const asRole = args.persona ? ` as a ${args.persona}` : ''
    log(`inducing ~${args.count} reasoning memories${asRole} for "${args.domain}" via ${args.model}…`)
    const induced = await induce(args, facts)
    let items = induced.map(toSeedItem).filter((x): x is SeedItem => x !== null)

    // Under a persona, stamp the "NOT investment advice" disclaimer onto every
    // item (content + metadata). Belt-and-suspenders with the prompt so an item
    // can never ship without it. Generic runs are untouched.
    if (args.persona) {
        const persona = args.persona
        items = items.map((i) => stampDisclaimer(i, persona))
    }

    const byType = items.reduce<Record<string, number>>((acc, i) => {
        acc[i.type] = (acc[i.type] ?? 0) + 1
        return acc
    }, {})
    log(`built ${items.length} items (${JSON.stringify(byType)})`)

    if (items.length === 0) fail('LLM produced no usable reasoning items')

    if (args.dryRun) {
        for (const i of items) {
            log(`\n--- ${i.type} ---\n${i.content}`)
        }
        log('\n(dry-run: nothing written)')
        return
    }

    await bulkIngest(args, items)
    log(`ingested ${items.length} reasoning memories into project ${args.projectId}.`)

    // Advertise the reasoning layer on the brain card so the marketplace shows
    // it. seed-brain.ts writes the card (facts-only) BEFORE induction runs, so
    // without this the catalog lists "N facts" and hides the
    // procedures/checklists/decompositions — the very thing that makes the brain
    // worth more than a plain facts/RAG dataset.
    await patchBrainCards(args, {
        procedures: byType['procedure'] ?? 0,
        checklists: byType['checklist'] ?? 0,
        decompositions: byType['decomposition'] ?? 0,
        total: items.length,
    })

    log('Review them in the console (Procedures / Checklists / Decompositions) before publishing the brain.')
}

type ReasoningCoverage = {
    procedures: number
    checklists: number
    decompositions: number
    total: number
}

/**
 * Re-patch every brain in the project so its card's coverage advertises the
 * induced reasoning layer. Reads each card and merges `coverage.reasoning` in,
 * preserving provenance / ontologyRef / fact coverage. Fail-soft: a listing or
 * patch error is logged, never fatal (the reasoning memories are already saved).
 */
async function patchBrainCards(args: Args, reasoning: ReasoningCoverage): Promise<void> {
    type BrainRow = { id: string, externalId?: string, card?: Record<string, unknown> }
    let brains: BrainRow[]
    try {
        const res = await apiCall<{ data?: BrainRow[] } | BrainRow[]>(
            args, 'GET', `/v1/projects/${args.projectId}/brains?limit=100`,
        )
        brains = Array.isArray(res) ? res : (res?.data ?? [])
    } catch (e) {
        log(`(could not list brains to update card coverage: ${(e as Error).message})`)
        return
    }
    if (brains.length === 0) {
        log('(no brain in this project yet — reasoning coverage will show once one is created/published)')
        return
    }
    for (const brain of brains) {
        const card = { ...(brain.card ?? {}) } as Record<string, unknown>
        card.coverage = { ...((card.coverage as Record<string, unknown>) ?? {}), reasoning }
        try {
            await apiCall(args, 'PATCH', `/v1/projects/${args.projectId}/brains/${brain.id}`, { card })
            log(`card updated: ${brain.externalId ?? brain.id} now advertises reasoning ${JSON.stringify(reasoning)}`)
        } catch (e) {
            log(`(could not patch brain ${brain.id} card: ${(e as Error).message})`)
        }
    }
}

function parseArgs(): Args {
    const map = new Map<string, string>()
    for (const arg of process.argv.slice(2)) {
        const m = arg.match(/^--([^=]+)=?(.*)$/)
        if (m) map.set(m[1], m[2])
    }
    const baseUrl = (map.get('base-url') ?? process.env.SEED_BRAIN_BASE_URL ?? '').replace(/\/$/, '')
    const projectId = map.get('project-id') ?? process.env.SEED_BRAIN_PROJECT_ID ?? ''
    const token = map.get('token') ?? process.env.SEED_BRAIN_TOKEN ?? ''
    const domain = map.get('domain') ?? ''
    if (!baseUrl || !projectId || !token) fail('--base-url, --project-id and --token are required')
    if (!domain) fail('--domain is required (e.g. "SEC financial-statement analysis")')
    const personaRaw = (map.get('persona') ?? process.env.SEED_BRAIN_PERSONA ?? '').trim().toLowerCase()
    if (personaRaw && personaRaw !== 'trader' && personaRaw !== 'advisor' && personaRaw !== 'analyst') {
        fail(`--persona must be trader, advisor, or analyst (got "${personaRaw}")`)
    }
    return {
        baseUrl,
        projectId,
        token,
        domain,
        count: Number(map.get('count') ?? '12'),
        model: map.get('model') ?? 'gpt-4o',
        llmBaseUrl: (map.get('llm-base-url') ?? process.env.LLM_BASE_URL ?? 'https://api.openai.com').replace(/\/$/, ''),
        fromFacts: map.has('from-facts'),
        dryRun: map.has('dry-run'),
        persona: personaRaw as Persona | '',
    }
}

function log(m: string): void {
    // eslint-disable-next-line no-console
    console.log(m)
}

function fail(m: string): never {
    // eslint-disable-next-line no-console
    console.error(`error: ${m}`)
    process.exit(1)
}

void main()
