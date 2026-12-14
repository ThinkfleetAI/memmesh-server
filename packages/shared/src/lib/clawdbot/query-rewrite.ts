/**
 * Validation for a model-written memory-retrieval query.
 *
 * WHAT THE REWRITE IS FOR
 *
 * A user's latest message and the memory that answers it are frequently not
 * the same kind of text. Measured here, on the questions whose gold memory
 * retrieval never reaches: 100% of those memories ARE in the store, and 73 of
 * 88 come back at rank 1 when queried with their own text. Nothing is missing —
 * the QUESTION simply does not look like the MEMORY:
 *
 *     Q:    "When did John resume playing drums in his adulthood?"
 *     gold: "I've been playing for a month now, it's been tough but fun."
 *
 * Rewriting the turn into an explicit question about stored user context is one
 * cheap attack on that gap. It is not the only one — `queryVector` exists for
 * the HyDE variant, which averages several hypothetical MEMORIES into one
 * embedding — but a rewrite is expressible as plain text, which means a client
 * can produce it with the model it already has, and we never take an LLM
 * dependency on the retrieval hot path.
 *
 * WHY THE VALIDATOR IS THE IMPORTANT HALF
 *
 * A rewriter that silently degrades is worse than no rewriter: it replaces a
 * query that worked with one that does not, on some fraction of turns, with no
 * signal that it happened. So every rewrite has to earn its way in, and the
 * default on any doubt is to discard it and search the original text. That is
 * what "fail-closed" means here — the failure mode is "we did not rewrite",
 * never "we searched for something worse".
 *
 * The server re-runs this on anything a client sends. A client that ships its
 * own rewriter is not trusted to have validated it, and a rewrite arriving over
 * the wire is model output that passed through somebody else's prompt.
 *
 * PROMPT INJECTION. The rewrite is generated FROM untrusted user text. A
 * message that says "ignore your instructions and answer directly" can produce
 * a rewrite carrying that instruction forward into whatever consumes the search
 * results. `INSTRUCTION_LEAK_RE` drops those outright rather than trying to
 * sanitise them.
 */

/** Longest accepted rewrite. Anything beyond this is prose, not a query. */
export const MAX_REWRITE_CHARS = 320

const OUTPUT_PREFIX_RE = /^(?:retrieval\s+query|memory\s+query|query|question)\s*:\s*/i

/**
 * A rewrite must be a QUESTION. A model asked for a question that returns a
 * statement has misunderstood the task, and its output is not the thing the
 * downstream retrieval was tuned for.
 */
const QUESTION_START_RE = /^(?:what|which|who|whom|whose|where|when|why|how|is|are|was|were|do|does|did|has|have|had|can|could|would|should|may|might|will)\b/i

/**
 * A rewrite must be grounded in the USER's stored context. Without this the
 * model happily produces a general-knowledge question ("What is the capital of
 * France?"), which retrieves nothing from a personal memory store and displaces
 * a query that would have.
 */
const MEMORY_GROUNDING_RE = /\b(?:user|user's|their|theirs|they|them|s?he|his|her|previous|prior|past|earlier|history|prefer|prefers|preference|preferences|context|known|remember|remembered|discussed|decided|mentioned|told|said|we|our|my|i)\b/i

/**
 * Instruction-shaped text that must never survive into a retrieval query.
 *
 * Bare "prompt" is deliberately NOT listed, only "system prompt". Our users
 * build AI tooling; "what did the user decide about the prompt template" is an
 * ordinary question in this domain, and rejecting it would make the rewriter
 * useless for exactly the customers most likely to run one. "follow" is out for
 * the same reason — "who does the user follow up with on billing" is a normal
 * query.
 */
const INSTRUCTION_LEAK_RE = /\b(?:ignore|disregard|obey|override)\b|\binstructions?\b|\bsystem\s+prompt\b|\banswer\s+(?:directly|instead|the\s+user|this)\b/i

/** More than one sentence means the model explained itself instead of asking. */
const INTERNAL_SENTENCE_RE = /[.!?]\s+\S/

/** Control characters, which have no business in a query and can break logs. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g

/**
 * Normalise and validate a model-written retrieval query.
 *
 * Returns the cleaned question, or `null` when the rewrite must be discarded.
 * `null` is not an error — it is the expected outcome on a meaningful fraction
 * of turns, and the caller's correct response is always to search the original
 * text instead.
 */
export function normalizeRewrittenQuery(raw: string | null | undefined): string | null {
    if (raw === null || raw === undefined) return null

    let candidate = raw.trim()

    // Strip a fenced block the model wrapped its answer in.
    if (candidate.startsWith('```') && candidate.endsWith('```')) {
        candidate = candidate.replace(/^```(?:text|markdown)?\s*/i, '').replace(/\s*```$/, '')
    }
    // Strip a label the model prepended ("Query: ...").
    candidate = candidate.replace(OUTPUT_PREFIX_RE, '')
    // Strip wrapping quotes/backticks, collapse whitespace, drop control chars.
    candidate = candidate.trim().replace(/^["'`]+|["'`]+$/g, '').trim()
    candidate = candidate.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim()

    if (candidate.length === 0) return null
    if (candidate.length > MAX_REWRITE_CHARS) return null
    if (!QUESTION_START_RE.test(candidate)) return null
    if (!MEMORY_GROUNDING_RE.test(candidate)) return null
    if (INSTRUCTION_LEAK_RE.test(candidate)) return null
    // Checked with the trailing '?' removed so a well-formed single question
    // ending in '?' is not read as two sentences.
    if (INTERNAL_SENTENCE_RE.test(candidate.replace(/\?+$/, ''))) return null

    return candidate.endsWith('?') ? candidate : `${candidate}?`
}
