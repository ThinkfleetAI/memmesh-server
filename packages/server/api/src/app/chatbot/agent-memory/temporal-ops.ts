/**
 * Deterministic date arithmetic for retrieved memories.
 *
 * WHY THIS EXISTS
 *
 * The answerer is an LLM, and LLMs do date arithmetic badly. Measured on the
 * LOCOMO benchmark, asked "how many weeks passed between Maria adopting Coco
 * and Shadow?", the model answered:
 *
 *     "Three weeks passed between Maria adopting Coco on August 6, 2023,
 *      and adopting Shadow on August 11, 2023."
 *
 * It retrieved both dates correctly and then computed a 5-day gap as "three
 * weeks". No amount of retrieval improvement fixes that — the evidence was
 * already in hand. 14 of 69 wrong temporal questions are this shape ("how
 * long", "how many weeks/months between"), plus 5 more that need a span
 * subtracted from a known date ("Max was family for 10 years and died in
 * 2023" -> got him in 2013).
 *
 * WHAT THIS DOES *NOT* DO
 *
 * It does not try to guess WHICH two events the question means. Pairing events
 * from a natural-language question is exactly the kind of inference that goes
 * wrong quietly, and a confidently wrong computed answer is worse than none —
 * the model would trust it over its own reading.
 *
 * Instead it supplies arithmetic that cannot be wrong: the distinct dates
 * present in the retrieved memories, in order, with the exact gap between
 * consecutive ones. The model still decides which events matter; it just no
 * longer has to subtract dates in its head.
 *
 * Emitted only for questions that actually ask about an interval, so ordinary
 * searches pay nothing.
 */

/** A date seen in retrieved text, with the memory it came from. */
type DatedMention = {
    date: Date
    /** ISO yyyy-mm-dd, the form used in the ladder. */
    iso: string
    /** Short excerpt for the reader to identify the event. */
    excerpt: string
}

const MONTHS: Record<string, number> = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
    august: 8, september: 9, october: 10, november: 11, december: 12,
    jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9,
    oct: 10, nov: 11, dec: 12,
}

/**
 * Does this question ask about an INTERVAL between two moments?
 *
 * Deliberately narrow. "When did X happen" is not included: a single-date
 * question gains nothing from a gap ladder, and emitting one on every temporal
 * search would add tokens to the majority of queries to help a minority.
 */
export function isIntervalQuestion(query: string): boolean {
    const q = query.toLowerCase()
    return (
        /\bhow\s+long\b/.test(q) ||
        /\bhow\s+much\s+time\b/.test(q) ||
        /\bhow\s+many\s+(day|week|month|year|hour)s?\b/.test(q) ||
        /\bafter\s+how\s+many\b/.test(q) ||
        /\bhow\s+old\b/.test(q) ||
        // "the gap/time between X and Y"
        /\b(gap|time|period|interval|span)\s+between\b/.test(q) ||
        /\bpassed\s+between\b/.test(q) ||
        /\bhow\s+soon\b/.test(q)
    )
}

/**
 * Every date mentioned in `text`, in the formats this corpus actually uses:
 * the `[yyyy-mm-dd]` stamp our own pipeline prefixes, plus "5 October 2022",
 * "October 5, 2022" and bare ISO.
 *
 * Invalid dates ("31 February") are dropped rather than rolled over — a
 * silently shifted date is worse than a missing one.
 */
export function extractDates(text: string): Date[] {
    const out: Date[] = []
    const push = (y: number, m: number, d: number): void => {
        if (m < 1 || m > 12 || d < 1 || d > 31) return
        const dt = new Date(Date.UTC(y, m - 1, d))
        // Reject rollovers: Date.UTC(2023, 1, 31) silently becomes 3 March.
        if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return
        out.push(dt)
    }

    for (const m of text.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) {
        push(Number(m[1]), Number(m[2]), Number(m[3]))
    }
    for (const m of text.matchAll(/\b(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})\b/g)) {
        const mo = MONTHS[m[2].toLowerCase()]
        if (mo) push(Number(m[3]), mo, Number(m[1]))
    }
    for (const m of text.matchAll(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/g)) {
        const mo = MONTHS[m[1].toLowerCase()]
        if (mo) push(Number(m[3]), mo, Number(m[2]))
    }
    return out
}

/** Whole days between two dates. Both are UTC midnight, so no DST skew. */
export function daysBetween(a: Date, b: Date): number {
    return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

/**
 * Render a day count the way a person would say it, keeping the exact figure.
 *
 * Both halves matter: "2 weeks" is what the gold answer looks like, and
 * "(14 days)" is what makes it checkable. Rounding alone is how "5 days"
 * became "three weeks" in the first place, so the precise count is never
 * dropped.
 */
export function humanizeDays(days: number): string {
    const n = Math.abs(days)
    if (n === 0) return 'same day'
    if (n === 1) return '1 day'
    if (n < 14) return `${n} days`
    if (n < 60) {
        const w = Math.round(n / 7)
        return `${n} days (~${w} week${w === 1 ? '' : 's'})`
    }
    if (n < 730) {
        const mo = Math.round(n / 30.44)
        return `${n} days (~${mo} month${mo === 1 ? '' : 's'})`
    }
    const y = (n / 365.25).toFixed(1)
    return `${n} days (~${y} years)`
}

function excerptAround(content: string): string {
    const clean = content.replace(/\s+/g, ' ').trim()
    return clean.length > 80 ? `${clean.slice(0, 77)}...` : clean
}

const QUERY_STOPWORDS = new Set([
    'how', 'many', 'much', 'long', 'when', 'what', 'where', 'which', 'who', 'why',
    'did', 'does', 'do', 'was', 'were', 'is', 'are', 'has', 'have', 'had', 'the',
    'a', 'an', 'and', 'or', 'but', 'of', 'in', 'on', 'at', 'to', 'for', 'with',
    'between', 'passed', 'take', 'took', 'get', 'got', 'go', 'went', 'his', 'her',
    'their', 'its', 'it', 'them', 'they', 'she', 'he', 'you', 'your', 'from',
    'days', 'day', 'weeks', 'week', 'months', 'month', 'years', 'year', 'hours',
    'time', 'after', 'before', 'since', 'that', 'this', 'there', 'about',
])

/** Content words from the question, used to decide which memories are on-topic. */
function queryTerms(query: string): string[] {
    return [...new Set(
        (query.toLowerCase().match(/[a-z][a-z']{2,}/g) ?? [])
            .filter(w => !QUERY_STOPWORDS.has(w)),
    )]
}

/**
 * Keep only memories that share a content word with the question.
 *
 * Without this the ladder is worse than useless. Measured on the real
 * "how many weeks between Maria adopting Coco and Shadow" search: the 30
 * retrieved memories covered adoptions by Jolene, James, Melanie and Andrew as
 * well as Maria, and an unfiltered ladder listed all of their dates and
 * reported a "full span" of 812 days across four unrelated people's lives.
 *
 * Falls back to the unfiltered set when nothing matches, so a question phrased
 * entirely in stopwords still gets something rather than silently nothing.
 */
function onTopic<T extends { content: string }>(query: string, results: T[]): T[] {
    const terms = queryTerms(query)
    if (terms.length === 0) return results
    const kept = results.filter(r => {
        const c = (r?.content ?? '').toLowerCase()
        return terms.some(t => c.includes(t))
    })
    return kept.length > 0 ? kept : results
}

/**
 * Label the two dates a memory can carry, so the reader does not have to guess
 * which is which.
 *
 * Our ingest writes both: a leading `[yyyy-mm-dd]` for when the turn was SAID,
 * and an inline `(yyyy-mm-dd)` where a relative phrase was resolved to when the
 * event HAPPENED. Neither is labelled, and 415 of 5,847 memories in the LOCOMO
 * corpus carry both — every memory that has a resolved event date.
 *
 * That ambiguity is not theoretical. Asked how long between two adoptions, the
 * answerer was shown:
 *
 *     [2023-08-11] Maria: I got a puppy two weeks ago (2023-07-28)! ... Coco
 *
 * and reported Coco's adoption as a different date entirely, because nothing
 * distinguished the date the sentence was typed from the date it describes.
 * Both readings are defensible when neither is marked.
 *
 * Applied at render time rather than at ingest so it fixes corpora that are
 * already written, and so the stored text stays the verbatim turn.
 */
export function labelDates(content: string): string {
    return content
        .replace(/^\[(\d{4}-\d{2}-\d{2})\]/, '[said $1]')
        .replace(/\((\d{4}-\d{2}-\d{2})\)/g, '(occurred $1)')
}

/**
 * The date an event HAPPENED, preferring a resolved parenthetical over the
 * conversation stamp.
 *
 * Our ingest pipeline rewrites relative phrases in place, so a turn reads
 * `[2023-08-11] Maria: I got a puppy two weeks ago (2023-07-28)`. The bracket
 * is when it was SAID; the parenthetical is when it HAPPENED, and for "when did
 * X happen" the parenthetical is the answer.
 *
 * This is the exact distinction the answerer got wrong: the text states Coco's
 * adoption as 28 July inside a turn stamped 11 August, and the answer came back
 * with neither — it reported 6 August, which is a different dog's adoption
 * date, pulled from a memory that named no dog at all.
 */
export function eventDates(content: string): Date[] {
    const parenthesised: Date[] = []
    for (const m of content.matchAll(/\(([^)]*)\)/g)) {
        parenthesised.push(...extractDates(m[1]))
    }
    return parenthesised.length > 0 ? parenthesised : extractDates(content)
}

/**
 * Build the interval ladder for an interval question, or null when there is
 * nothing useful to say.
 *
 * Returns null when fewer than two distinct dates were retrieved — with one
 * date there is no interval, and inventing one from the query's own text would
 * be exactly the confident guess this module avoids.
 */
export function buildIntervalHint(
    query: string,
    results: { content: string }[],
    maxDates = 8,
): string | null {
    if (!isIntervalQuestion(query)) return null

    const seen = new Map<string, DatedMention>()
    for (const r of onTopic(query, results)) {
        const content = r?.content ?? ''
        for (const d of eventDates(content)) {
            const iso = d.toISOString().slice(0, 10)
            // Keep the FIRST mention of each date: results arrive in rank
            // order, so the first is the best-scoring context for that date.
            if (!seen.has(iso)) {
                seen.set(iso, { date: d, iso, excerpt: excerptAround(content) })
            }
        }
    }
    if (seen.size < 2) return null

    // Cap the ladder by RELEVANCE, then display chronologically.
    //
    // Selecting the chronological extremes instead — the obvious first cut —
    // drops exactly the dates the question is about. Measured on the real
    // "weeks between Maria adopting Coco and Shadow" search: Coco's adoption
    // (28 July, resolved inline in a top-ranked memory) fell in the elided
    // middle, so the ladder omitted one of the two dates the question asked
    // for. `seen` is populated in result order and JS Maps preserve insertion
    // order, so taking the first N keeps the best-ranked dates.
    const byRelevance = [...seen.values()]
    const kept = byRelevance.slice(0, maxDates)
        .sort((a, b) => a.date.getTime() - b.date.getTime())

    const lines = kept.map((m, i) => {
        const gap = i === 0
            ? ''
            : `  [+${humanizeDays(daysBetween(kept[i - 1].date, m.date))} since previous]`
        return `- ${m.iso}${gap}\n    ${m.excerpt}`
    })

    // Span over what is SHOWN. Reporting a span whose endpoints are not in the
    // ladder reads as a contradiction and invites the model to trust a number
    // it cannot see the basis for.
    const total = humanizeDays(daysBetween(kept[0].date, kept[kept.length - 1].date))
    const elided = byRelevance.length > kept.length
        ? `\n(${byRelevance.length - kept.length} lower-ranked date(s) not shown)`
        : ''

    return [
        '## Computed dates (deterministic — prefer these over your own arithmetic)',
        ...lines,
        `\nSpan shown, ${kept[0].iso} to ${kept[kept.length - 1].iso}: ${total}${elided}`,
    ].join('\n')
}
