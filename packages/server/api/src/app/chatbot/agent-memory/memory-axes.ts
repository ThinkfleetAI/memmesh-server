/**
 * The structured axes a memory can be retrieved along, derived from what we
 * already know at write time and currently throw away.
 *
 * Measured across one benchmark conversation of 689 memories, exactly one axis
 * carries usable variation:
 *
 *     brainId     100%   1 distinct value   (constant within a brain)
 *     scope       100%   1                  (constant)
 *     type        100%   1                  (constant)
 *     validFrom   100%   19                 <- the only real variation
 *     sessionKey    0%   locationId 0%   chatIdentityId 0%
 *     category      0%   chatbotId  0%   subjectContactId 0%
 *
 * So every question has to be answered by embedding similarity alone, because
 * there is nothing else to slice by. "Everything John said in that session" is
 * not a query this store can express, which is why subject enumeration
 * uniquely answered 2 questions out of 400 — it had no subject axis and had to
 * resolve people by name-matching a project-wide entity table.
 *
 * Both values below are free. The speaker is the first token of nearly every
 * stored memory, and the session is the date the turn belongs to.
 */

/**
 * The speaker of a stored conversational turn.
 *
 * Memories are written as "John: I've been playing for a month now" — the
 * ingest client keeps the name deliberately, because "who said it" is
 * load-bearing. We then discard it everywhere downstream.
 *
 * This matters beyond faceting: the dependency parser takes a `speaker`
 * argument and its own notes record that memory subjects are 77.5% pronouns,
 * and that "without the turn's speaker the subject side of every key fails to
 * match. Supplying it took subject+verb match rate from 7.8% to 44.3%." The
 * write path has never passed it.
 *
 * Deliberately strict. A false positive writes a wrong speaker onto a memory
 * and makes "everything X said" quietly incorrect, which is worse than leaving
 * it unset:
 *
 *   - the name must lead the string
 *   - it must be short, and look like a name rather than a sentence
 *   - the colon must come before any sentence punctuation, so
 *     "I told him: stop" is not read as a speaker called "I told him"
 */
const SPEAKER = /^\s*([A-Z][\p{L}'’.-]{0,28}(?:\s+[A-Z][\p{L}'’.-]{0,28}){0,2})\s*:\s+/u

/**
 * A leading `[YYYY-MM-DD] ` stamp written by our own date annotation.
 *
 * `annotateRelativeDates` prefixes stored content with the event date, so a
 * memory reads "[2023-05-08] Caroline: I went…" rather than "Caroline: I went…".
 * Every rule below anchors the name to the START of the string, so that prefix
 * silently defeats all of them.
 *
 * create() never noticed because it parses the RAW request before annotating.
 * Anything reading a STORED memory — which is the only thing available after a
 * write, and what /observe has to work with — got null for every annotated row.
 */
const DATE_STAMP = /^\s*\[\d{4}-\d{2}-\d{2}\]\s*/

export function parseSpeaker(content: string | null | undefined): string | null {
    const text = (content ?? '').replace(DATE_STAMP, '').trimStart()
    if (text.length === 0) return null
    const colon = text.indexOf(':')
    if (colon < 0) return null
    // A colon appearing after sentence punctuation is not a speaker tag.
    const before = text.slice(0, colon)
    if (/[.!?]/.test(before)) return null
    const m = SPEAKER.exec(text)
    if (!m) return null
    const name = m[1].trim()
    // Guard against prose that happens to start capitalised and contain a colon
    // ("Note: ...", "Warning: ..."). A speaker is a name, and these are not.
    const NON_SPEAKER = new Set(['note', 'warning', 'error', 'update', 'edit',
        'todo', 'summary', 'subject', 're', 'fwd', 'ps'])
    if (NON_SPEAKER.has(name.toLowerCase())) return null
    return name
}

/**
 * The session a memory belongs to.
 *
 * `sessionKey` exists as a column and is NULL across the entire corpus — the
 * ingest client never sends it. Until it does, a session is identifiable as
 * (brainId, event date): every turn of a conversation session shares the
 * session's date. Measured on the benchmark corpus that grouping gives a median
 * of 11 memories per session and a maximum of 35, which is the right
 * granularity for "show me everything around this".
 *
 * Derived rather than invented: if the caller supplies a real sessionKey it
 * wins, because it knows the true boundary and the date is only a proxy.
 */
export function deriveSessionKey(params: {
    supplied?: string | null
    validFrom?: string | Date | null
}): string | null {
    if (params.supplied) return params.supplied
    const v = params.validFrom
    if (!v) return null
    const d = v instanceof Date ? v : new Date(v)
    if (Number.isNaN(d.getTime())) return null
    // Date-grained, UTC: a session is a conversation on a day, and using the
    // full timestamp would put every turn in a session of its own.
    return `d:${d.toISOString().slice(0, 10)}`
}
