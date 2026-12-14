/**
 * Memory Token Budget System
 *
 * Controls how much of the context window is allocated to persistent memory,
 * using tiered compression strategies to maximize information density.
 *
 * PATENT NOTE: "Token-Budgeted Hierarchical Memory Injection for AI Agents"
 * — dynamically allocates context window tokens across memory hierarchy tiers
 * (platform/project/agent/user) using importance-weighted compression,
 * ensuring agents receive maximum institutional knowledge within strict
 * token constraints. Novel aspects:
 * 1. Tiered token allocation: platform memories get guaranteed minimum,
 *    remaining budget distributed by scope priority
 * 2. Importance-weighted truncation: low-importance memories compressed
 *    or dropped first
 * 3. Confidence-based filtering: unverified memories excluded under
 *    tight budgets
 * 4. Deduplication across scopes: project-level facts not repeated
 *    if already covered by platform-level memory
 */

/**
 * Rough token estimation: ~4 chars per token for English text.
 * Conservative estimate to avoid overflowing context.
 */
export function estimateTokens(text: string): number {
    return Math.ceil(text.length / 3.5)
}

export interface MemoryEntry {
    scope: string
    type: string
    category: string | null
    content: string
    confidence: number
    importance: number
    source: string | null
}

export interface TokenBudgetConfig {
    /** Total tokens allocated for memory context. Default: 1500 */
    totalBudget: number
    /** Minimum tokens reserved for platform-level memories. Default: 200 */
    platformMinimum: number
    /** Minimum confidence to include under tight budgets. Default: 0.7 */
    confidenceThreshold: number
    /** Maximum single-memory length in chars before truncation. Default: 300 */
    maxMemoryChars: number
}

const DEFAULT_CONFIG: TokenBudgetConfig = {
    totalBudget: 1500,
    platformMinimum: 200,
    confidenceThreshold: 0.7,
    maxMemoryChars: 300,
}

/** Share of the total budget reserved for the reasoning block as a whole. */
const REASONING_BUDGET_SHARE = 0.4

/**
 * The reasoning types, in the order a model should read them: the approach, then
 * the dead ends to avoid, then the checks to verify against. Order is also
 * budget priority — if the envelope runs out, checks are dropped before the
 * approach is.
 */
const REASONING_SECTIONS: ReadonlyArray<{ type: string, header: string }> = [
    { type: 'procedure', header: '## Procedures (how this is done here)' },
    { type: 'failure', header: '## Known dead ends (tried here, did not work)' },
    { type: 'checklist', header: '## Verify before you finish' },
]

function isReasoningType(type: string): boolean {
    return REASONING_SECTIONS.some((s) => s.type === type)
}

/**
 * Assemble memory context within a token budget.
 *
 * Reasoning memories (procedure / failure / checklist) are lifted out of the
 * bullet-fact list into their own explicit sections, because a cheaper model
 * reasons better when handed the *procedure* — or the dead end, or the check —
 * than when the same thing is flattened into a fact. They share one reserved
 * slice of the budget (see REASONING_BUDGET_SHARE); the remaining memory
 * (facts, preferences, …) is assembled scope-by-scope as before.
 */
export function assembleMemoryWithinBudget(
    memories: MemoryEntry[],
    config: Partial<TokenBudgetConfig> = {},
): string | null {
    const cfg = { ...DEFAULT_CONFIG, ...config }

    if (memories.length === 0) return null

    const reasoning = memories.filter((m) => isReasoningType(m.type))
    const facts = memories.filter((m) => !isReasoningType(m.type))

    // Reasoning memories (procedures, failures, checklists) are high-value for
    // on-domain reasoning, so reserve up to 40% of the budget for them AS A
    // WHOLE — each claiming 40% independently would let three sections promise
    // 120% of the budget between them. They draw from one envelope in priority
    // order: the approach first, then the dead ends to avoid, then the checks —
    // which is also the order a model should read them in.
    let remaining = Math.floor(cfg.totalBudget * REASONING_BUDGET_SHARE)
    const reasoningSections: string[] = []
    for (const section of REASONING_SECTIONS) {
        const items = reasoning.filter((m) => m.type === section.type)
        if (items.length === 0 || remaining <= 0) continue
        const rendered = formatBlocksWithinBudget(
            items,
            section.header,
            remaining,
            cfg.maxMemoryChars,
        )
        if (!rendered) continue
        reasoningSections.push(rendered)
        remaining -= estimateTokens(rendered)
    }

    const reasoningTokens = reasoningSections.reduce(
        (sum, s) => sum + estimateTokens(s),
        0,
    )
    const factsSection = assembleFactsWithinBudget(facts, {
        ...cfg,
        totalBudget: Math.max(0, cfg.totalBudget - reasoningTokens),
    })

    const parts = [factsSection, ...reasoningSections].filter(Boolean)
    return parts.length > 0 ? parts.join('\n\n') : null
}

/**
 * Assemble non-procedural memory context within a token budget.
 *
 * Strategy:
 * 1. Sort memories by scope priority (platform > project > agent > user)
 * 2. Within each scope, sort by importance DESC, confidence DESC
 * 3. Truncate long memories to maxMemoryChars
 * 4. Under tight budgets, drop low-confidence and low-importance memories
 * 5. Deduplicate: skip memories whose content is a substring of an already-included memory
 * 6. Format with minimal overhead (no verbose headers)
 */
function assembleFactsWithinBudget(
    memories: MemoryEntry[],
    config: Partial<TokenBudgetConfig> = {},
): string | null {
    const cfg = { ...DEFAULT_CONFIG, ...config }

    if (memories.length === 0) return null

    // Scope priority map
    const scopePriority: Record<string, number> = {
        platform: 1,
        project: 2,
        agent: 3,
        user: 4,
        session: 5,
    }

    // Sort by scope priority, then importance, then confidence
    const sorted = [...memories].sort((a, b) => {
        const scopeDiff = (scopePriority[a.scope] ?? 9) - (scopePriority[b.scope] ?? 9)
        if (scopeDiff !== 0) return scopeDiff
        const impDiff = b.importance - a.importance
        if (impDiff !== 0) return impDiff
        return b.confidence - a.confidence
    })

    // Phase 1: Budget check — if tight, filter by confidence
    let candidates = sorted
    let budgetEstimate = estimateTokens(
        sorted.map(m => formatMemoryLine(m, cfg.maxMemoryChars)).join('\n'),
    )

    if (budgetEstimate > cfg.totalBudget) {
        // Drop low-confidence memories first
        candidates = sorted.filter(m => m.confidence >= cfg.confidenceThreshold)
    }

    // Phase 2: Deduplicate — skip near-duplicates
    const included: string[] = []
    const deduped: MemoryEntry[] = []
    for (const mem of candidates) {
        const normalized = mem.content.toLowerCase().trim()
        const isDuplicate = included.some(existing =>
            existing.includes(normalized) || normalized.includes(existing),
        )
        if (!isDuplicate) {
            deduped.push(mem)
            included.push(normalized)
        }
    }

    // Phase 3: Build output within budget, scope by scope
    const lines: string[] = []
    let currentTokens = 0
    let currentScope = ''

    // Reserve header tokens
    const headerOverhead = estimateTokens('## Memory\n\n### Platform\n### Project\n### Agent\n### User\n')
    currentTokens += headerOverhead

    for (const mem of deduped) {
        const line = formatMemoryLine(mem, cfg.maxMemoryChars)
        const lineTokens = estimateTokens(line)

        // Check scope header
        if (mem.scope !== currentScope) {
            const scopeHeader = `\n### ${mem.scope.charAt(0).toUpperCase() + mem.scope.slice(1)}`
            const headerTokens = estimateTokens(scopeHeader)
            if (currentTokens + headerTokens + lineTokens > cfg.totalBudget) break
            lines.push(scopeHeader)
            currentTokens += headerTokens
            currentScope = mem.scope
        }

        if (currentTokens + lineTokens > cfg.totalBudget) {
            // Try to fit a truncated version
            const truncated = truncateContent(mem.content, Math.floor((cfg.totalBudget - currentTokens) * 3.5))
            if (truncated.length > 20) {
                const truncLine = `- [${mem.type}] ${truncated}`
                lines.push(truncLine)
            }
            break
        }

        lines.push(line)
        currentTokens += lineTokens
    }

    if (lines.filter(l => !l.startsWith('\n###')).length === 0) return null

    return `## Memory\n${lines.join('\n')}`
}

/**
 * Render procedural memories as an explicit `## Procedures` how-to section,
 * highest-importance first, greedily within the reserved budget. Procedure
 * `content` is already a rendered how-to block (renderProcedureContent), so we
 * emit it verbatim (allowing more chars than a fact line) under an optional
 * category heading. Returns null if nothing fits.
 */
function formatBlocksWithinBudget(
    entries: MemoryEntry[],
    header: string,
    budget: number,
    maxChars: number,
): string | null {
    let tokens = estimateTokens(header)
    const blocks: string[] = []

    const sorted = [...entries].sort((a, b) => b.importance - a.importance)
    for (const p of sorted) {
        const heading = p.category ? `### ${p.category}\n` : ''
        // These carry pre-rendered multi-line blocks (renderProcedureContent /
        // renderFailureContent / renderChecklistContent), not one-line facts,
        // so they're allowed proportionally more room.
        const body = truncateContent(p.content, maxChars * 4)
        const block = `\n${heading}${body}`
        const blockTokens = estimateTokens(block)
        if (tokens + blockTokens > budget) break
        blocks.push(block)
        tokens += blockTokens
    }

    if (blocks.length === 0) return null
    return `${header}${blocks.join('')}`
}

function formatMemoryLine(mem: MemoryEntry, maxChars: number): string {
    const content = truncateContent(mem.content, maxChars)
    const confidenceTag = mem.confidence < 0.8 ? ' [?]' : ''
    const catTag = mem.category ? `/${mem.category}` : ''
    return `- [${mem.type}${catTag}] ${content}${confidenceTag}`
}

function truncateContent(content: string, maxChars: number): string {
    if (content.length <= maxChars) return content
    return content.slice(0, maxChars - 3) + '...'
}
