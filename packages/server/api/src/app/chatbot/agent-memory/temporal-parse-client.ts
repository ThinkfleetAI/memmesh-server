/**
 * Resolve the time a QUESTION pins, as an interval.
 *
 * Measured problem: on time-pinned LOCOMO failures, an exact-date memory was
 * retrieved for only 3 of 15 questions, and 2 had nothing within a week. The
 * pool is chosen by similarity alone — "on March 16, 2022" contributes nothing
 * to what comes back, so the model reasons correctly over the wrong window.
 *
 * The phrasings that fail are intervals, not points:
 *
 *     "in the beginning of January 2023"
 *     "the first weekend of October 2023"
 *     "the last week of October 2023"
 *     "towards the end of summer 2023"
 *
 * which is why this returns `{ start, end }` rather than a date.
 *
 * Two tiers, deliberately:
 *
 *   1. Duckling (facebook/duckling) over HTTP when MEMORY_DUCKLING_URL is set.
 *      It resolves all of the above plus relative forms ("last month", "two
 *      weeks ago") that LongMemEval is full of, and returns proper intervals.
 *      Haskell, so it deploys as a sidecar next to spacy-dep and GLiNER.
 *   2. A small local parser otherwise, covering absolute month/year forms.
 *
 * The fallback exists so the retrieval path can be built, tested and measured
 * BEFORE the sidecar is deployed — and so a sidecar outage degrades to "no
 * window" rather than to an error. Every failure here returns null, which means
 * "do not constrain", never "constrain to nothing".
 */
import { FastifyBaseLogger } from 'fastify'

export type TimeWindow = {
    /** Inclusive lower bound. */
    start: Date
    /** EXCLUSIVE upper bound — half-open so adjacent windows cannot double-count. */
    end: Date
    /** Which tier produced this, for logging and A/B attribution. */
    source: 'duckling' | 'local'
    /** The text that was resolved, for debugging bad windows. */
    text: string
}

const DUCKLING_URL = (): string | undefined =>
    process.env.MEMORY_DUCKLING_URL?.trim() || undefined

/** Master switch. Off unless explicitly enabled — this widens the candidate
 *  pool, and a retrieval path that widens the pool must be opted into. */
export function isTemporalParseEnabled(): boolean {
    return process.env.AP_MEMORY_DATE_WINDOW_ENABLED === 'true'
}

/**
 * How far either side of a resolved window to also accept, in days.
 *
 * Not zero: conversation dates and event dates disagree — someone says "last
 * weekend I went bowling" on the Tuesday. On the failures measured, 10 of 15
 * had a relevant memory within 7 days of the pinned date while only 3 had one
 * ON it, so a hard boundary would discard most of the signal this exists to
 * capture.
 */
export function dateWindowSlackDays(): number {
    const raw = Number(process.env.AP_MEMORY_DATE_WINDOW_SLACK_DAYS ?? 7)
    return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 7
}

/**
 * How many in-window memories to add to the pool.
 *
 * Small on purpose. This arm exists to guarantee the window is REPRESENTED, not
 * to flood the pool with it — the last structural arm that widened aggressively
 * regressed both benchmarks. 12 covers a month of a typical conversation while
 * staying under 10% of a ~200 candidate pool.
 */
export function dateWindowTopN(): number {
    const raw = Number(process.env.AP_MEMORY_DATE_WINDOW_TOP_N ?? 12)
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 12
}

/**
 * Similarity bump applied to candidates inside the question's time window.
 *
 * Small on purpose. Measured: 73% of time-pinned failures already had an
 * in-window memory in the returned 50, at ranks 14-48 — they are retrieved and
 * then out-ranked, so this needs to break ties, not re-sort the list.
 *
 * The last change that let a structural signal override dense ranking (RRF plus
 * a widened KG fetch) cost -2.42 on LOCOMO and -6.57 on LongMemEval. 0.05 on a
 * 0..1 cosine moves a rank-20 candidate up a handful of places without
 * displacing a genuinely strong match.
 */
export function dateWindowBoost(): number {
    const raw = Number(process.env.AP_MEMORY_DATE_WINDOW_BOOST ?? 0.05)
    return Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 1) : 0.05
}

/**
 * Share of the returned page reserved for in-window memories.
 *
 * Measured motivation: boosting RANK did not work. In-window memories moved up
 * (median 14 -> 10) and fixed 1 of 10 time-pinned failures, and one failing
 * question had its in-window memory at rank 1 both before and after. The model
 * is shown 50 dated memories spanning years and picks on topic, not on time.
 *
 * Capped rather than absolute so a wide window — a bare year, say — cannot
 * evict the whole page. At 0.5 with limit 50 that is 25 reserved slots.
 *
 * 0.5 is measured, not chosen. Swept on 210 time-pinned questions (passes AND
 * failures, so regressions would show), scoring RETRIEVAL rather than answers —
 * gold rank is deterministic on a reset corpus, while the answerer contributes
 * +-1.4 points of noise that swamps effects this size:
 *
 *     share   top-1   top-5   top-10    net   sign-test p
 *     OFF        98     149      166      -        -
 *     0.3       109     156      172    +12     0.207
 *     0.5       110     154      176    +23     0.0018
 *     0.7       108     154      176    +21     0.0046
 *
 * 0.3 was too timid to clear significance and 0.7 adds nothing, so the effect
 * saturates around half the page. Gold is LOST on only 5 of 210 questions.
 */
export function dateWindowPageShare(): number {
    const raw = Number(process.env.AP_MEMORY_DATE_WINDOW_PAGE_SHARE ?? 0.5)
    return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 1) : 0.5
}

const MONTHS: Record<string, number> = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
}
const MONTH_RE = Object.keys(MONTHS).join('|')

function utc(y: number, m: number, d: number): Date {
    return new Date(Date.UTC(y, m, d, 0, 0, 0, 0))
}

/**
 * Absolute forms only. Anything relative ("last month") needs a reference date
 * the caller does not reliably have, and guessing one silently shifts the whole
 * window — that is Duckling's job, not this one's.
 */
export function parseTimeWindowLocal(query: string): TimeWindow | null {
    if (!query) return null
    const q = query.toLowerCase()

    // "March 16, 2022" / "16 March 2022" — a single day.
    const dayFirst = new RegExp(`\\b(\\d{1,2})\\s+(${MONTH_RE})\\s*,?\\s*((?:19|20)\\d\\d)\\b`, 'i').exec(q)
    const monthFirst = new RegExp(`\\b(${MONTH_RE})\\s+(\\d{1,2})\\s*,?\\s*((?:19|20)\\d\\d)\\b`, 'i').exec(q)
    if (dayFirst || monthFirst) {
        const [d, mo, y] = dayFirst
            ? [Number(dayFirst[1]), MONTHS[dayFirst[2]], Number(dayFirst[3])]
            : [Number(monthFirst![2]), MONTHS[monthFirst![1]], Number(monthFirst![3])]
        const start = utc(y, mo, d)
        return { start, end: utc(y, mo, d + 1), source: 'local', text: (dayFirst ?? monthFirst)![0] }
    }

    // "beginning/early of January 2023", "end/late of October 2023", or a bare
    // "in January 2023". Thirds of a month rather than exact weeks: the phrasing
    // is vague, so the window should be too.
    // Alternation is ordered, so the LONGER phrases must come first: with
    // `first week` ahead of `first weekend`, "first weekend of October" captures
    // only "first week" and silently widens the window from 7 days to 10.
    const partial = new RegExp(
        `\\b(?:(first weekend|last weekend|first week|last week|beginning|start|early|middle|mid|end|late)\\s+(?:of\\s+)?)?(${MONTH_RE})\\s+((?:19|20)\\d\\d)\\b`, 'i',
    ).exec(q)
    if (partial) {
        const qualifier = (partial[1] || '').toLowerCase()
        const mo = MONTHS[partial[2]]
        const y = Number(partial[3])
        const daysInMonth = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate()
        let from = 1
        let to = daysInMonth + 1
        // Same ordering trap in the branches: test the weekend forms before the
        // week forms, since "first weekend" contains "first week".
        if (qualifier === 'first weekend') { from = 1; to = 8 }
        else if (qualifier === 'last weekend') { from = daysInMonth - 6; to = daysInMonth + 1 }
        else if (/beginning|start|early|first week/.test(qualifier)) { from = 1; to = 11 }
        else if (/middle|mid/.test(qualifier)) { from = 10; to = 21 }
        else if (/end|late|last week/.test(qualifier)) { from = daysInMonth - 9; to = daysInMonth + 1 }
        return { start: utc(y, mo, from), end: utc(y, mo, to), source: 'local', text: partial[0] }
    }

    // Seasons, northern-hemisphere. Coarse on purpose, but a leading qualifier
    // ("towards the end of summer 2023") narrows it — Duckling drops that
    // qualifier and returns the whole season, which is a 3x wider window than
    // the question asked for.
    const season = new RegExp(
        `\\b(?:(beginning|start|early|middle|mid|end|late)\\s+(?:of\\s+)?)?(spring|summer|fall|autumn|winter)\\s+((?:19|20)\\d\\d)\\b`, 'i',
    ).exec(q)
    if (season) {
        const y = Number(season[3])
        const spans: Record<string, [number, number, number, number]> = {
            spring: [2, 1, 5, 1], summer: [5, 1, 8, 1],
            fall: [8, 1, 11, 1], autumn: [8, 1, 11, 1], winter: [11, 1, 2, 1],
        }
        const name = season[2].toLowerCase()
        const [m1, d1, m2, d2] = spans[name]
        const endYear = name === 'winter' ? y + 1 : y
        let start = utc(y, m1, d1)
        let end = utc(endYear, m2, d2)
        const qual = (season[1] || '').toLowerCase()
        if (qual) {
            // Thirds of the season. The phrasing is vague, so the window should
            // be too — but a third is much closer than the whole season.
            const span = end.getTime() - start.getTime()
            if (/beginning|start|early/.test(qual)) end = new Date(start.getTime() + span / 3)
            else if (/middle|mid/.test(qual)) {
                start = new Date(start.getTime() + span / 3)
                end = new Date(end.getTime() - span / 3)
            }
            else if (/end|late/.test(qual)) start = new Date(end.getTime() - span / 3)
        }
        return { start, end, source: 'local', text: season[0] }
    }

    // A bare year, last: it is the least selective and must not pre-empt the
    // more specific patterns above.
    const year = /\b((?:19|20)\d\d)\b/.exec(q)
    if (year) {
        const y = Number(year[1])
        return { start: utc(y, 0, 1), end: utc(y + 1, 0, 1), source: 'local', text: year[0] }
    }
    return null
}

type DucklingValue = {
    type?: string
    value?: string
    from?: { value?: string }
    to?: { value?: string }
}

/**
 * Ask Duckling. Returns null on anything unexpected — an outage must degrade to
 * "no window", never to an error on the search path.
 */
async function parseWithDuckling(
    query: string,
    referenceDate: Date | undefined,
    log: FastifyBaseLogger,
): Promise<TimeWindow | null> {
    const url = DUCKLING_URL()
    if (!url) return null
    try {
        const body = new URLSearchParams({
            locale: 'en_US',
            text: query,
            dims: '["time"]',
        })
        if (referenceDate) {
            // Duckling anchors relative expressions to this. Without it,
            // "last month" resolves against the server clock, which for a 2023
            // conversation is three years wrong.
            body.set('reftime', String(referenceDate.getTime()))
        }
        const res = await fetch(`${url.replace(/\/$/, '')}/parse`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
            signal: AbortSignal.timeout(Number(process.env.AP_MEMORY_DUCKLING_TIMEOUT_MS ?? 800)),
        })
        if (!res.ok) return null
        const parsed = await res.json() as Array<{ body?: string, value?: DucklingValue }>
        // Longest match wins: "the first weekend of October 2023" should beat
        // the bare "2023" Duckling also reports.
        const best = parsed
            .filter((p) => p?.value)
            .sort((a, b) => (b.body?.length ?? 0) - (a.body?.length ?? 0))[0]
        if (!best?.value) return null
        const v = best.value
        if (v.type === 'interval' && v.from?.value && v.to?.value) {
            return { start: new Date(v.from.value), end: new Date(v.to.value), source: 'duckling', text: best.body ?? '' }
        }
        if (v.value) {
            // A grain-less instant. Treat as that whole day; the slack around
            // the window does the rest.
            const d = new Date(v.value)
            if (Number.isNaN(d.getTime())) return null
            const end = new Date(d.getTime())
            end.setUTCDate(end.getUTCDate() + 1)
            return { start: d, end, source: 'duckling', text: best.body ?? '' }
        }
        return null
    }
    catch (err) {
        log.debug({ err }, 'duckling parse failed — continuing without a date window')
        return null
    }
}

/**
 * Resolve the window a question pins, Duckling first and the local parser as a
 * fallback. Null means "this question does not pin a time" — the caller must
 * then leave retrieval unconstrained rather than constrain it to nothing.
 */
export async function parseTimeWindow(
    query: string,
    log: FastifyBaseLogger,
    referenceDate?: Date,
): Promise<TimeWindow | null> {
    if (!isTemporalParseEnabled() || !query) return null

    // Duckling takes the first shot — it is the more capable parser and it owns
    // the relative forms the local one deliberately refuses.
    //
    // But "it returned something" is not the same as "it understood the
    // phrase". Measured against the live sidecar, Duckling drops leading
    // QUALIFIERS and still answers confidently:
    //
    //   "the first weekend of October 2023" -> matched "weekend of October"
    //                                          (a month of weekends, not one)
    //   "towards the end of summer 2023"    -> matched "summer"
    //                                          (3x wider than asked)
    //
    // A wrong window is worse than no window: it retrieves the wrong period
    // confidently and the arm fails soft, so nothing surfaces the mistake. So
    // when the query carries a qualifier that Duckling's matched span did NOT
    // include, treat that as a miss and let the local parser — which resolves
    // those precisely — answer instead.
    const duck = await parseWithDuckling(query, referenceDate, log)
    if (duck && !droppedAQualifier(query, duck.text)) return duck

    const local = parseTimeWindowLocal(query)
    if (local) {
        if (duck) log.debug({ duckling: duck.text, local: local.text }, 'duckling dropped a qualifier — using local')
        return local
    }
    // Local cannot resolve it either; Duckling's partial answer still beats
    // nothing, since the arm only ADDS candidates.
    return duck
}

/**
 * Did Duckling's matched span omit a qualifier the query actually carried?
 *
 * These words change the window by 3x or more ("first weekend" vs "weekend",
 * "end of summer" vs "summer"), so losing one is a silent precision failure
 * rather than a rounding error.
 */
function droppedAQualifier(query: string, matched: string): boolean {
    const QUALIFIERS = /\b(first|last|beginning|start|early|middle|mid|end|late)\b/gi
    const inQuery = new Set((query.toLowerCase().match(QUALIFIERS) ?? []).map((w) => w.toLowerCase()))
    if (inQuery.size === 0) return false
    const inMatch = new Set(((matched || '').toLowerCase().match(QUALIFIERS) ?? []).map((w) => w.toLowerCase()))
    for (const q of inQuery) if (!inMatch.has(q)) return true
    return false
}
