/**
 * Is this prompt worth spending a retrieval on?
 *
 * WHY THIS EXISTS
 *
 * Automatic recall runs before the turn, on whatever the user just typed. A
 * meaningful share of those turns are "ok", "thanks", "go ahead", "lgtm" —
 * acknowledgements that carry no semantic signal at all. Recalling against them
 * costs a full query embedding plus a cross-encoder pass and returns whatever
 * happens to be nearest to a content-free string.
 *
 * That cost is not marginal for us. Measured on the customer path, query
 * embedding plus rerank is the overwhelming majority of search latency — the
 * reranker alone is ~86.5% of p50 — and it is a blocking round-trip in front of
 * the model's first token. Skipping it on a turn that cannot benefit is the
 * cheapest latency win available, because the work avoided is the expensive
 * work rather than a slice of it.
 *
 * There is a correctness argument too. Injecting stale user context in front of
 * a one-word reply is an active harm: the model is handed a page of memories
 * about last week's project and asked to respond to "yep", and it will
 * sometimes take the memories as the subject.
 *
 * WHERE IT BELONGS — AND WHERE IT DOES NOT
 *
 * This gates AUTOMATIC recall only: prefetch, pre-turn context injection, the
 * memory-provider integrations. It must NOT gate an explicit `memory_search`
 * tool call. If an agent deliberately searches for the string "ok", that is a
 * strange query but it is one somebody asked for, and silently returning
 * nothing for it is a bug rather than an optimisation.
 *
 * Kept in `shared` so the API, the SDK, and the external memory-provider
 * plugins all test the same predicate. Two copies of this regex would drift,
 * and the drift would be invisible — the failure mode is "recall silently
 * stopped happening for some clients on some words", which no test catches
 * unless the definition is shared.
 */

/**
 * Anchored alternation of acknowledgements, greetings, and continuations.
 *
 * THE ANCHORING IS THE WHOLE TRICK. The alternation may only be followed by
 * whitespace or punctuation, never by more word characters. Without that,
 * `no` swallows `node`, `k` swallows `k8s`, `ok` swallows `okta`, and `hi`
 * swallows `hipaa` — and every one of those is a real query someone would
 * type into a memory system. With it, the trailing-punctuation variants people
 * actually write ("thanks!", "ok.", "done???", "sure :)") still match.
 */
const TRIVIAL_PROMPT_RE = new RegExp(
    '^(?:'
    + 'yes|no|ok|okay|kk|sure|thanks|thank you|thx|ty|y|n|yep|yup|nope|nah|yeah|'
    + 'hi|hey|hello|yo|sup|hiya|morning|good morning|good evening|'
    + 'continue|go ahead|go on|proceed|carry on|do it|keep going|next|'
    + 'got it|understood|makes sense|cool|nice|great|perfect|awesome|done|'
    + 'lgtm|sounds good|will do|np|no problem|k|'
    + 'bye|goodbye|see ya|later|cheers|ttyl'
    + ')'
    // Trailing punctuation, emoticon glyphs, and whitespace only. A word
    // character here would mean the alternation matched a PREFIX, which is
    // exactly the bug this class exists to prevent.
    + '[\\s!?.:;,"\'~()\\[\\]{}<>*&^%$#@+=`\\u2018\\u2019\\u201c\\u201d\\u2014\\u2013\\u2026\\u00a0-]*$',
    'i',
)

/**
 * True when a prompt carries too little signal to justify a retrieval.
 *
 * Empty or whitespace-only input, slash commands, and bare
 * greetings/acknowledgements all count. Anything else — including a short but
 * substantive query like "prius" or "k8s" — does not.
 */
export function isTrivialPrompt(text: string | null | undefined): boolean {
    if (text === null || text === undefined) return true
    const stripped = text.trim()
    if (stripped.length === 0) return true
    // A slash command is an instruction to the client, not a question for the
    // memory store. Recalling against "/reset" retrieves noise at full price.
    if (stripped.startsWith('/')) return true
    return TRIVIAL_PROMPT_RE.test(stripped)
}
