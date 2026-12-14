import { createHash } from 'node:crypto'

import { MemoryItemType, MemorySearchResult } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { agentMemoryService } from './agent-memory-item-service'
import { assembleMemoryWithinBudget, estimateTokens, MemoryEntry } from './memory-token-budget'
import { resolveSubject, SubjectOrigin } from './subject-inference'

/**
 * Build an injectable context bundle FROM A CONVERSATION.
 *
 * WHY THIS EXISTS ALONGSIDE buildContext()
 *
 * `buildContext` takes `subject: {kind, externalId}` — you must already know
 * WHO before you can ask what we know. That is the right shape for the
 * behavioural surface (profile a customer, predict for an account) and the
 * wrong shape for the case that actually makes memory disappear into an
 * assistant: a host application that has a conversation in hand, no subject
 * id, and one turn's worth of time to decide what the model should see.
 *
 * Without this entry point every integrator writes the same glue — pick a
 * query out of the conversation, call search, decide how much fits — and
 * memory quality becomes a function of how well each of them wrote it. The
 * two halves already existed (`search` and `assembleMemoryWithinBudget`);
 * nothing connected them, and neither was reachable as one call.
 *
 * WHAT IT RETURNS AND WHY IT IS NOT JUST A STRING
 *
 * `context` is the ready-to-inject block, which is all most callers use. The
 * structured fields beside it exist so that a caller can tell the difference
 * between "we know nothing about this" and "we knew plenty and the budget cut
 * it" — `droppedForBudget` — and so that anything that ends up in a model's
 * context window can be traced back to rows: `memoryIds` feeds `explain()`.
 * A bare string makes both of those impossible and makes a bad answer
 * un-debuggable.
 */

export type ConversationTurn = {
    role?: string
    content: string
}

export type ConversationContextParams = {
    platformId: string
    projectId: string
    /** Raw text, or the turns themselves. Turns are preferred: see below. */
    conversation: string | ConversationTurn[]
    /**
     * What the caller is about to do ("draft a reply about the renewal").
     * Weighted ahead of the conversation when both are present — the intent
     * describes the NEXT turn, and that is what context is being fetched for.
     */
    intent?: string
    /** Hard cap on the assembled block. Default 1200. */
    tokenBudget?: number
    /** Candidate pool before budgeting. Default 25. */
    limit?: number
    /**
     * Min-necessary access: drop these categories before assembly, so medical
     * or HR memory never reaches a query that has no business seeing it. Same
     * contract as ContextBundle.excludeCategories.
     */
    excludeCategories?: string[]
    /** Brain isolation. A consumer of a published brain MUST pass this. */
    brainId?: string | null
    actor?: string
    /**
     * Audience ids the CALLER holds, from `readableAudiences(principal)`.
     *
     * Omitted means the caller holds nothing and sees unrestricted rows only —
     * the same fail-safe default `search`, `getOne` and `list` use. This path
     * was deliberately left unwired when the row-ACL landed, because `actor` is
     * a string rather than a principal and mapping one to the other needed a
     * decision. Threading it here means a caller that HAS a principal can now
     * pass its holdings, and one that does not is no worse off than before.
     */
    audience?: string[]
    /**
     * The digest this conversation was last given, from a previous bundle's
     * `contextDigest`.
     *
     * When the newly assembled block matches it, the bundle comes back with a
     * null context and `unchanged: true`. Re-injecting an identical block every
     * turn is how a memory section becomes wallpaper: it costs its tokens each
     * time and teaches the model to skip it.
     *
     * Caller-supplied rather than cached here on purpose. This function is
     * stateless and may run on any instance; the caller is the thing that owns
     * the conversation and therefore the only place that reliably knows what
     * the last turn saw.
     */
    lastContextDigest?: string
    /**
     * The model's context window, for sizing the block against how full the
     * conversation ALREADY is. Default 200k.
     */
    contextWindow?: number
}

export type ConversationContextBundle = {
    /** Ready to inject, or null when nothing relevant was found. */
    context: string | null
    /**
     * WHO we decided this is about, and how sure we are of that. Null when the
     * conversation gave us nothing to anchor on — which the caller should
     * treat as a prompt to pass a subject explicitly, not as an error.
     */
    subject: { kind: string, externalId: string, origin: SubjectOrigin, confidence: number } | null
    /** Every row that reached the block. Feed any of these to explain(). */
    memoryIds: string[]
    /** Honest within ~15% — same estimator the budgeter itself uses. */
    tokensEstimate: number
    tokenBudget: number
    /**
     * Candidates that were retrieved and did NOT survive the budget.
     * Non-zero here means "raise the budget", not "we have nothing".
     */
    droppedForBudget: number
    /** The query the retrieval actually ran on. Surfaced for debugging. */
    query: string
    /**
     * Digest of the assembled block. Hand it back as `lastContextDigest` next
     * turn to stay quiet when nothing changed.
     */
    contextDigest: string | null
    /**
     * True when a block was assembled and matched `lastContextDigest`, so
     * `context` is null by CHOICE rather than for want of anything to say.
     * The two are very different and a caller that cannot tell them apart will
     * report "no memory" for a conversation that has plenty.
     */
    unchanged: boolean
}

/** Cap on the derived query. Beyond this, more text stops adding signal. */
const MAX_QUERY_CHARS = 600

/** How many trailing turns feed the query when turns are supplied. */
const RECENT_TURN_WINDOW = 6

/**
 * Reduce a conversation to a retrieval query.
 *
 * Pure and exported so the heuristic is testable without a database — this is
 * the part most likely to need tuning, and the part whose failures are least
 * visible (a slightly wrong query returns plausible, wrong context).
 *
 * WHY THE TAIL, NOT THE WHOLE THING. Embedding an entire conversation returns
 * its average topic, which is not what anyone is asking about. The live
 * question is at the end. Older turns are dropped rather than compressed
 * because a summary of them would be a second inference on the latency path
 * this call exists to stay off.
 *
 * WHY INTENT LEADS. When the caller says what it is about to do, that is a
 * better description of the needed context than anything already said.
 */
export function deriveRetrievalQuery(
    conversation: string | ConversationTurn[],
    intent?: string,
): string {
    const parts: string[] = []

    const trimmedIntent = intent?.trim()
    if (trimmedIntent) parts.push(trimmedIntent)

    if (typeof conversation === 'string') {
        parts.push(conversation.trim())
    }
    else {
        const recent = conversation
            .filter((t) => typeof t?.content === 'string' && t.content.trim().length > 0)
            .slice(-RECENT_TURN_WINDOW)
        // Most recent LAST, so that when the cap truncates it is the oldest
        // context that goes, not the live question.
        parts.push(...recent.map((t) => t.content.trim()))
    }

    const joined = parts.filter((p) => p.length > 0).join('\n')
    if (joined.length <= MAX_QUERY_CHARS) return joined
    // Keep the TAIL on overflow, for the same reason we take the tail of the
    // conversation in the first place.
    return joined.slice(joined.length - MAX_QUERY_CHARS)
}

/**
 * The turn to attribute the conversation to.
 *
 * The LAST human turn, not the first and not the concatenation: subject
 * inference reads a speaker tag or first-person phrasing, and both are
 * properties of an individual turn that concatenation destroys.
 */
function attributableTurn(conversation: string | ConversationTurn[]): { text: string, role?: string } {
    if (typeof conversation === 'string') return { text: conversation }
    const human = [...conversation]
        .reverse()
        .find((t) => {
            const role = (t.role ?? 'user').toLowerCase()
            return role !== 'assistant' && role !== 'system' && (t.content ?? '').trim().length > 0
        })
    return { text: human?.content ?? '', role: human?.role }
}

function toMemoryEntry(m: MemorySearchResult): MemoryEntry & { id: string } {
    return {
        id: m.id,
        scope: m.scope,
        type: m.type,
        category: m.category,
        content: m.content,
        confidence: m.confidence,
        importance: m.importance,
        source: m.source,
    }
}

/**
 * How much a memory of this kind is worth in an injected block.
 *
 * Not all memory is equally worth someone's context window. Measured on a
 * real corpus of 467: 339 were `reasoning_trace` — verbatim transcripts of past
 * sessions — against 32 rules, 28 constraints, 15 facts and 10 decisions.
 * Traces outnumber distilled knowledge five to one, so a purely
 * relevance-ordered candidate list fills the budget with "a past session that
 * also mentioned deployment" before it reaches "the rule about deployments".
 *
 * A trace is evidence and worth storing — it is how the knowledge was arrived
 * at. It is a poor thing to inject unasked: long, specific to a moment that has
 * passed, and a record of what happened rather than what is true.
 */
function typeWeight(type: string | null | undefined): number {
    switch ((type ?? '').toLowerCase()) {
        case 'rule':
        case 'constraint':
        case 'decision':
        case 'policy':
            return 3
        case 'fact':
        case 'preference':
        case 'reference':
        case 'project':
            return 2
        case 'reasoning_trace':
        case 'procedure':
        case 'failure':
            return 1
        default:
            return 2
    }
}

/**
 * Order candidates so durable knowledge reaches the budget first.
 *
 * Stable: retrieval already ranked these by relevance and is better at that
 * than a type table is, so this promotes kinds without reordering within one.
 */
export function preferDurable<T extends { type?: string | null }>(items: T[]): T[] {
    return items
        .map((item, i) => ({ item, i }))
        .sort((a, b) => typeWeight(b.item.type) - typeWeight(a.item.type) || a.i - b.i)
        .map(({ item }) => item)
}

/**
 * Kinds that are STANDING: true regardless of what was just asked.
 *
 * Only `RULE` today. The engine-side vocabulary also has `constraint`; this
 * enum does not, and inventing one here would be a second opinion about what a
 * memory type means. One entry rather than a bare constant so adding a kind is
 * one line when the vocabularies are reconciled.
 */
const STANDING_TYPES = [MemoryItemType.RULE] as const

/**
 * A standing memory has to be short enough to repeat every turn.
 *
 * Ours are frequently not. Measured on a real corpus: of 24 rows typed as rules
 * or constraints, 21 were multi-thousand-character audit reports and entity
 * schemas that had been extracted into those types wholesale. Injecting one of
 * those on every turn would cost more than everything it displaced.
 *
 * A long rule is not lost — it stays reachable by search. It is simply not
 * something we say unprompted.
 */
const STANDING_MAX_CHARS = 320

/**
 * How many standing memories to carry, by how full the window is.
 *
 * This curve runs the OPPOSITE way to the recall budget, deliberately. A
 * recalled memory is situational and competes with the working set, so it gives
 * way as space runs out. A standing rule is the thing most at risk of being
 * forgotten in a long conversation: it was stated once, thousands of tokens
 * ago, and the model has been reading since. Late is exactly when it needs
 * restating.
 */
export function standingSlice(occupiedTokens: number, contextWindow: number): number {
    const pct = contextWindow > 0 ? (occupiedTokens / contextWindow) * 100 : 0
    if (pct <= 40) return 3
    if (pct <= 70) return 4
    return 5
}

/**
 * Render the standing block, and say what could not be carried.
 *
 * The reason this exists, from a real session: an operator had two codebases at
 * different paths, the fact was in memory, a search for it returned hits — and
 * the agent still conflated them, because nothing put it in front of the agent
 * and the agent did not know to ask. Relevance retrieval cannot fix that:
 * "which repo am I in" does not resemble "how does the embedding catch-up
 * work", so no ranker will ever surface one alongside the other. A standing
 * fact has to be stated rather than matched.
 *
 * The trailing count is the other half of the same problem. What cannot be
 * inlined is named rather than dropped, so an agent that would not have thought
 * to query memory is at least told there is something there to query.
 */
export function renderStanding(
    items: { id: string, content: string }[],
    max: number,
): { block: string, ids: Set<string> } {
    const short = items.filter((m) => {
        const t = (m.content ?? '').trim()
        return t.length > 0 && t.length <= STANDING_MAX_CHARS
    })
    const kept = short.slice(0, max)
    const ids = new Set(kept.map((m) => m.id))
    if (kept.length === 0) return { block: '', ids }

    const lines = kept.map((m) => `  - ${m.content.trim().replace(/\s+/g, ' ')}`)
    const oversized = items.length - short.length
    if (oversized > 0) {
        lines.push(
            `  - ${oversized} more standing item(s) are too long to inline `
            + '— search memory before assuming anything about layout, deploys, or prior decisions.',
        )
    }
    return { block: `<standing-context>\n${lines.join('\n')}\n</standing-context>`, ids }
}

/** Rough token count. Same 4-chars-per-token estimator used elsewhere here. */
function roughTokens(text: string): number {
    return Math.ceil(text.length / 4)
}

/**
 * How many tokens the conversation already occupies.
 *
 * The engine-side equivalent reads a real `usage` block off the transcript.
 * There is no transcript here, so the conversation we were handed IS the
 * measurement — it is the thing that will be sent.
 */
export function conversationTokens(conversation: string | ConversationTurn[]): number {
    if (typeof conversation === 'string') return roughTokens(conversation)
    // `content`, not `text`. The turn type has always spelled it `content`;
    // reading a field that does not exist made every turn measure as zero, so
    // a long conversation looked empty and got the largest possible block at
    // exactly the wrong moment.
    return conversation.reduce((n, t) => n + roughTokens(t.content ?? ''), 0)
}

/**
 * The block budget, given how full the window already is.
 *
 * Deliberately shrinking. Recalled memories are situational and large, so as
 * the window fills the marginal memory is worth less than whatever it displaces
 * — and what it displaces is the conversation the model is actually reasoning
 * about. It never reaches zero: the alternative to one memory is the model
 * guessing.
 *
 * A fixed 1200 was the previous behaviour and is wrong at both ends — too timid
 * on an empty window, too greedy on a nearly-full one.
 */
export function budgetForOccupancy(occupiedTokens: number, contextWindow: number, ceiling: number): number {
    const pct = contextWindow > 0 ? (occupiedTokens / contextWindow) * 100 : 0
    const share = pct <= 40 ? 1 : pct <= 70 ? 0.66 : pct <= 85 ? 0.33 : 0.15
    return Math.max(120, Math.round(ceiling * share))
}

/** Stable digest of an assembled block, for the unchanged check. */
export function contextDigestOf(text: string): string {
    return createHash('sha256').update(text).digest('hex').slice(0, 32)
}

export async function buildConversationContext(
    log: FastifyBaseLogger,
    params: ConversationContextParams,
): Promise<ConversationContextBundle> {
    // The ceiling the caller allows, then narrowed by how full the window
    // already is. See `budgetForOccupancy`.
    const budgetCeiling = Math.max(1, params.tokenBudget ?? 1200)
    const occupied = conversationTokens(params.conversation)
    const contextWindow = params.contextWindow ?? 200_000
    const tokenBudget = budgetForOccupancy(occupied, contextWindow, budgetCeiling)
    const limit = Math.max(1, Math.min(params.limit ?? 25, 200))
    const query = deriveRetrievalQuery(params.conversation, params.intent)

    const anchor = attributableTurn(params.conversation)
    const resolved = resolveSubject({ text: anchor.text, role: anchor.role })

    const empty: ConversationContextBundle = {
        context: null,
        subject: resolved == null
            ? null
            : { ...resolved.subject, origin: resolved.origin, confidence: resolved.confidence },
        memoryIds: [],
        tokensEstimate: 0,
        tokenBudget,
        droppedForBudget: 0,
        query,
        contextDigest: null,
        unchanged: false,
    }

    if (query.trim().length === 0) return empty

    let hits: MemorySearchResult[]
    try {
        hits = await agentMemoryService(log).search({
            platformId: params.platformId,
            projectId: params.projectId,
            query,
            limit,
            brainId: params.brainId ?? undefined,
            actor: params.actor,
            // Row-level read access. Absent means "holds nothing", which sees
            // unrestricted rows only — so a caller that has not been updated
            // narrows rather than widens.
            audience: params.audience,
        })
    }
    catch (err) {
        // Context assembly sits on the request path of whatever the host app is
        // doing. A memory outage must degrade that turn to "no context", never
        // fail it — the same contract the MCP search tool already honours.
        log.warn({ err, projectId: params.projectId }, 'conversation-context: search failed, returning empty context')
        return empty
    }

    const excluded = new Set((params.excludeCategories ?? []).map((c) => c.toLowerCase()))
    // What is always true here, fetched whether or not it resembles the
    // question. Read through `list` rather than `search` because there is no
    // query to match against — the whole point is that these do not have to
    // match. Failure is silent: standing context is an improvement on the
    // block, never a precondition for producing one.
    let standingRows: { id: string, content: string, type?: string | null }[] = []
    try {
        const fetched = await Promise.all(
            STANDING_TYPES.map((type) => agentMemoryService(log).list({
                platformId: params.platformId,
                projectId: params.projectId,
                type,
                limit: 12,
                audience: params.audience,
            })),
        )
        standingRows = fetched.flat()
    }
    catch (err) {
        log.warn({ err, projectId: params.projectId }, 'conversation-context: standing fetch failed')
    }
    const standing = renderStanding(standingRows, standingSlice(occupied, contextWindow))

    const candidates = preferDurable(
        hits
            // Anything the standing block already said. `preferDurable`
            // promotes exactly these rows, so without this the same rule is
            // paid for twice in one assembly.
            .filter((m) => !standing.ids.has(m.id))
            .filter((m) => m.category == null || !excluded.has(m.category.toLowerCase()))
            .map(toMemoryEntry),
    )

    if (candidates.length === 0) return empty

    const assembled = assembleMemoryWithinBudget(candidates, { totalBudget: tokenBudget })
    if (assembled == null) {
        // Nothing survived the budget — but standing context does not depend on
        // the budget and is exactly what a caller with no other memory needs.
        if (standing.block.length > 0) {
            return {
                ...empty,
                context: standing.block,
                contextDigest: contextDigestOf(standing.block),
                droppedForBudget: candidates.length,
            }
        }
        return { ...empty, droppedForBudget: candidates.length }
    }

    // Nothing new to say. Reported as `unchanged` rather than as an empty
    // result, because "we have nothing" and "you already have this" call for
    // opposite reactions from the caller.
    // Standing context leads. It is short, it is always true, and a model that
    // reads only the top of an injected block should meet it first.
    const context = standing.block.length > 0
        ? `${standing.block}\n${assembled}`
        : assembled

    const contextDigest = contextDigestOf(context)
    if (params.lastContextDigest != null && params.lastContextDigest === contextDigest) {
        return { ...empty, contextDigest, unchanged: true }
    }

    // Which candidates actually SURVIVED. The budgeter returns rendered text
    // rather than the list it kept, so membership is recovered by looking for
    // each candidate's content in the block. Content is truncated to
    // maxMemoryChars during assembly, so match on a prefix rather than the
    // whole string — an exact-match check here would report every truncated
    // memory as dropped and make droppedForBudget useless on exactly the
    // long memories it exists to warn about.
    const kept = candidates.filter((m) => {
        const probe = m.content.trim().slice(0, 40)
        return probe.length > 0 && assembled.includes(probe)
    })

    return {
        context,
        subject: empty.subject,
        memoryIds: kept.map((m) => m.id),
        tokensEstimate: estimateTokens(context),
        tokenBudget,
        droppedForBudget: candidates.length - kept.length,
        query,
        contextDigest,
        unchanged: false,
    }
}
