/**
 * Resolve first-person possessives against the speaker of the turn they were
 * said in, so a consumer reading a returned memory does not have to.
 *
 * THE PROBLEM
 *
 * Memories are stored as the turn that was actually spoken:
 *
 *     [2023-05-08] Melanie: Oliver hid his bone in my slipper again
 *
 * Ask "where did Oliver hide his bone?" and the honest answer from that text
 * is "in my slipper" — which is useless to anyone who is not Melanie. The
 * speaker is right there in the row and in the content, and every consumer is
 * left to join the two themselves. For a memory product that join is our job:
 * the point of storing who said something is to be able to say whose it was.
 *
 * WHAT IT DOES NOT DO
 *
 * It does not rewrite the stored row. Verbatim recall of what a person
 * actually said is a property of the product — the moment we edit stored text
 * we can no longer answer "what did she say", only "what did we decide she
 * meant". The resolution is applied to the copy that search RETURNS, and the
 * original is still visible inside it.
 *
 * The annotation is inline rather than a new response field, deliberately:
 *
 *     Oliver hid his bone in my [Melanie's] slipper again
 *
 * This is the same shape the corpus already uses for dates, where
 * `annotateRelativeDates` writes "yesterday (2023-06-26)" — so consumers, and
 * the models reading them, have already met the idiom. It also means every
 * existing caller (MCP, the SDKs, the benchmark harness) benefits with no
 * change at either end, where a `resolvedContent` field would have delivered
 * nothing until thirteen SDKs shipped support for it.
 *
 * WHY ONLY "my"
 *
 * "our" is shared possession. "our camping trip", "our last chat", "our
 * anniversary" belong to both parties, and resolving them to the row's speaker
 * asserts sole ownership of something jointly held — a confident, wrong
 * rewrite, which is worse than the ambiguity it replaces. 314 memories (5.4%)
 * contain "our" and all of them are left exactly as they are.
 *
 * "I" and "we" on the subject side need no help: the "Speaker:" prefix
 * immediately in front of them already answers who is speaking.
 *
 * MEASURED REACH (clean corpus, 5,864 memories)
 *
 *     contain "my", resolvable ......... 1,208  (20.6%)
 *     ...with no speaker to resolve to ....... 0
 *     skipped as unsafe ....................  34   (2.8%)
 *     RESOLVED ......................... 1,174  (20.0%)
 *
 * The 2.8% is worth stating plainly, because an earlier pass measured it at
 * 32.8% and that number was wrong by 12x. Its quote-detector counted every
 * apostrophe as a quotation mark, so "don't", "I'm" and "Melanie's" each read
 * as an open quote — in a corpus of chat turns that inflates the unsafe bucket
 * toward everything, and it very nearly bought a per-row confidence model to
 * solve a problem affecting thirty-four rows.
 */

/**
 * An apostrophe inside a word: `don't`, `Melanie's`, `livin'` is not one
 * because nothing follows it, but `it’s` is.
 *
 * Stripping these BEFORE looking for quote marks is the whole correction. Any
 * `'` or `’` that survives is sitting at a word boundary, where it really can
 * be a quotation mark.
 */
const APOSTROPHE = /(\p{L})['’](\p{L})/gu

/**
 * Reporting verbs. "Rob said his rent went up and my landlord did too" mixes
 * two people's possessions in one turn, and we cannot tell from the string
 * which "my" belongs to whom.
 */
const REPORTING_VERB = /\b(said|told|asked|replied|says|tells|wrote|mentioned|admitted)\b/i

const MY = /\bmy\b/i

/**
 * Whether resolving "my" in this text against the row's speaker could
 * attribute possession to the wrong person.
 *
 * Deliberately over-cautious: it skips turns like `Tim: one of my favorites`
 * merely because they also quote a book title. Skipping a safe row costs
 * nothing — the consumer is left exactly where it is today — while resolving
 * an unsafe one states something false. With the real rate at 2.8% there is no
 * pressure to be clever here.
 */
export function firstPersonIsAmbiguous(text: string): boolean {
    const deApostrophed = text.replace(APOSTROPHE, '$1$2')
    // A pair, not a single mark: one stray quote is far more often a typo or a
    // foot/inch mark than an actual quotation.
    const quotes = deApostrophed.match(/["“”'’]/g)?.length ?? 0
    if (quotes >= 2) return true
    // Only ambiguous if the reported speech could CONTAIN the "my" — a turn
    // ending "...and that's what I told her" has nothing after the verb.
    const verb = REPORTING_VERB.exec(text)
    return verb != null && MY.test(text.slice(verb.index))
}

/**
 * `Melanie` -> `Melanie's`, `Chris` -> `Chris'`.
 *
 * The trailing-s rule is the conventional one. Which of `Chris'`/`Chris's` is
 * "correct" is a house-style argument with no bearing on comprehension, and
 * the reader resolves either instantly.
 */
export function possessive(name: string): string {
    return /s$/i.test(name) ? `${name}'` : `${name}'s`
}

/** Every standalone `my`, in either case. */
const EVERY_MY = /\bmy\b/gi

/**
 * Annotate every first-person possessive in `content` with whose it is.
 *
 * Returns `content` unchanged when there is no speaker, nothing to resolve, or
 * the turn is ambiguous — the caller can always use the result directly.
 *
 * Every occurrence is annotated rather than just the first: the reader needs
 * the resolution attached to the noun they are actually asked about, and "in
 * my slipper" being the third "my" in a turn is not a reason to leave it
 * unresolved. The cost is roughly three tokens per occurrence on a fifth of
 * rows — around a hundred tokens on a fifty-memory page.
 */
export function resolveFirstPerson(
    content: string | null | undefined,
    speaker: string | null | undefined,
): string {
    const text = content ?? ''
    if (text.length === 0) return text
    if (speaker == null || speaker.trim().length === 0) return text
    if (!MY.test(text)) return text
    if (firstPersonIsAmbiguous(text)) return text

    const owner = possessive(speaker.trim())
    return text.replace(EVERY_MY, (m) => `${m} [${owner}]`)
}
