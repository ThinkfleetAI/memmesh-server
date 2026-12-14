import { FastifyBaseLogger } from 'fastify'

/**
 * Resolve the relative time phrases in a memory AT WRITE TIME and annotate the
 * text with the absolute date they refer to.
 *
 * WHY THIS IS AN INGEST CONCERN
 *
 * At write time we hold both halves of the answer and then throw the
 * combination away. A stored memory looks like this:
 *
 *     content   "John: I've been playing for a month now, it's been tough but fun."
 *     validFrom 2022-03-27
 *
 * 2022-03-27 minus "a month" is February 2022 — which is the gold answer to
 * "When did John resume playing drums in his adulthood?", a question we get
 * wrong. We store the sentence verbatim and leave the subtraction to the
 * answerer, three steps later, from a date in a prompt header, competing with
 * 49 other memories. It answers "March 27, 2022" — the date stamped on a
 * DIFFERENT drum memory.
 *
 * IT FIXES BOTH FAILURE MODES AT ONCE, which nothing in the retrieval line did:
 *
 *   - RETRIEVAL. The gold turn above contains no date and never says "drums",
 *     so a query about when John resumed drumming cannot reach it. Annotated,
 *     it contains "February 2022".
 *   - ANSWERING. The absolute date is stated, so no arithmetic is required.
 *
 * Measured on 539 real memories carrying an unresolved relative phrase:
 * Duckling resolves 76% correctly against the memory's own date, and 0% suffer
 * the qualifier-dropping that forced a local fallback on the QUERY side (write
 * text says "last month", not "towards the end of summer"). The 24% it misses
 * are almost entirely "lately" (69) and "recently" (50) — vague by nature, and
 * refusing them is correct rather than a gap to plug. A confidently wrong date
 * in memory text is worse than an honest vague phrase.
 *
 * TWO RULES, both learned the hard way here:
 *
 *   ANNOTATE, NEVER REWRITE. The original sentence is left byte-identical and
 *   the resolution is appended. A wrong resolution must be visibly additive,
 *   not a silent corruption of what someone actually said.
 *
 *   ONLY CONCRETE VALUES. If Duckling returns nothing, we write nothing. We do
 *   not guess, and we do not mine neighbouring memories for a date: measured on
 *   172 vague memories, the "clues" in sibling turns were spurious 94% of the
 *   time — a model year in "1968 Kustom K-200A", a birthday ten years ago,
 *   somebody else's travel plan.
 */

const DUCKLING_URL = (): string | undefined =>
    process.env.MEMORY_DUCKLING_URL ?? process.env.AP_MEMORY_DUCKLING_URL

export function isIngestTemporalAnnotationEnabled(): boolean {
    return process.env.AP_MEMORY_ANNOTATE_DATES === 'true'
}

/** Cap per memory: a turn with a dozen date phrases is a transcript, not a fact. */
const MAX_ANNOTATIONS = 3

/**
 * Phrases worth resolving. Deliberately NARROW.
 *
 * Only expressions whose meaning depends on when they were said — those are the
 * ones the reader cannot resolve without the memory's date. An absolute date
 * already in the text needs no help, and annotating it would add noise to every
 * memory that was already fine.
 */
const NUMBER_WORD: Record<string, number> = {
    a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
}
const UNIT_DAYS: Record<string, number> = {
    day: 1, days: 1, week: 7, weeks: 7, month: 30, months: 30, year: 365, years: 365,
}

/**
 * "for a month now", "two years back" — a DURATION running up to the moment of
 * speaking. The date being described is the START, which is that duration
 * BEFORE the memory's own date.
 *
 * Ours, not Duckling's, and this is the concrete case where the split matters.
 * Asked to parse "a month now" Duckling matches only the word `now` and returns
 * the reference date itself — so the very memory this feature was built for,
 *
 *     "I've been playing for a month now"   validFrom 2022-03-27
 *
 * was annotated "= March 27, 2022" when the answer is February 2022. A
 * confidently wrong date is worse than an unresolved phrase, which is exactly
 * what this rule exists to prevent.
 */
const DURATION_TO_NOW = new RegExp(
    '\\b(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d{1,2})\\s+'
    + '(day|days|week|weeks|month|months|year|years)\\s+(?:now|back)\\b',
    'gi',
)

/** Everything Duckling resolves correctly on its own. */
const RELATIVE = new RegExp(
    '\\b(?:a|one|two|three|four|five|six|seven|eight|nine|ten|\\d{1,2})\\s+'
    + '(?:day|days|week|weeks|month|months|year|years)\\s+ago\\b'
    + '|\\b(?:last|next|this|past)\\s+'
    + '(?:week|month|year|summer|winter|spring|fall|autumn|weekend|night|'
    + 'monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b'
    + '|\\b(?:yesterday|tomorrow)\\b',
    'gi',
)

type DucklingGrain = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year'
type DucklingEntry = {
    body?: string
    value?: {
        type?: string
        value?: string
        grain?: DucklingGrain
        from?: { value?: string, grain?: DucklingGrain }
        to?: { value?: string }
    }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December']

/**
 * Render at the precision Duckling actually resolved to.
 *
 * A "month" grain rendered as a specific day invents precision that was never
 * in the source — "last month" means July 2023, not the 1st of July. That
 * matters because the answerer quotes what it reads.
 */
function render(iso: string, grain: DucklingGrain | undefined): string | null {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return null
    const y = d.getUTCFullYear()
    const m = MONTHS[d.getUTCMonth()]
    if (grain === 'year') return String(y)
    if (grain === 'month' || grain === 'quarter') return `${m} ${y}`
    return `${m} ${d.getUTCDate()}, ${y}`
}

async function resolvePhrase(
    phrase: string,
    reference: Date,
    log: FastifyBaseLogger,
): Promise<string | null> {
    const url = DUCKLING_URL()
    if (!url) return null
    try {
        const body = new URLSearchParams({
            locale: 'en_US',
            text: phrase,
            dims: '["time"]',
            // The memory's OWN date. Without it Duckling anchors to the server
            // clock, which for a 2022 conversation is four years wrong — and
            // wrong in a way that looks successful.
            reftime: String(reference.getTime()),
        })
        const res = await fetch(`${url.replace(/\/$/, '')}/parse`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
            signal: AbortSignal.timeout(
                Number(process.env.AP_MEMORY_DUCKLING_TIMEOUT_MS ?? 800)),
        })
        if (!res.ok) return null
        const parsed = await res.json() as DucklingEntry[]
        const best = parsed
            .filter((p) => p?.value)
            .sort((a, b) => (b.body?.length ?? 0) - (a.body?.length ?? 0))[0]
        const v = best?.value
        if (!v) return null
        // The match must COVER the phrase we asked about. Duckling happily
        // resolves a fragment: given "a month now" it matches the bare word
        // "now" and returns the reference date, which looks like a successful
        // resolution and is the reference date restated. Require most of the
        // phrase to be accounted for.
        const matched = (best.body ?? '').trim()
        if (matched.length < Math.ceil(phrase.trim().length * 0.6)) return null
        if (v.type === 'value' && v.value) return render(v.value, v.grain)
        if (v.type === 'interval' && v.from?.value) return render(v.from.value, v.from.grain)
        return null
    }
    catch (err) {
        // Fail soft: an unannotated memory is exactly today's behaviour.
        log.warn({ err, phrase }, 'temporal annotation skipped')
        return null
    }
}

/**
 * Returns `content` with resolved dates appended, or the original string when
 * there is nothing to add.
 *
 * The annotation is a suffix rather than an inline splice: splicing into a
 * sentence risks mangling the speaker's words, and the goal is only to put the
 * absolute date somewhere the embedding and the answerer can both see it.
 */
export async function annotateRelativeDates(
    content: string,
    reference: Date | null | undefined,
    log: FastifyBaseLogger,
): Promise<string> {
    if (!isIngestTemporalAnnotationEnabled()) return content
    if (!content || !reference || Number.isNaN(reference.getTime())) return content
    // Already annotated — the backfill must be safe to run twice.
    if (content.includes('[dates:')) return content

    const seen = new Set<string>()
    const phrases: string[] = []
    for (const m of [...content.matchAll(DURATION_TO_NOW), ...content.matchAll(RELATIVE)]) {
        const p = m[0]
        const key = p.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        phrases.push(p)
        if (phrases.length >= MAX_ANNOTATIONS) break
    }
    if (phrases.length === 0) return content

    const parts: string[] = []
    for (const p of phrases) {
        const abs = resolveDurationLocally(p, reference) ?? await resolvePhrase(p, reference, log)
        // Only concrete values. Nothing resolved means nothing written.
        if (abs) parts.push(`${p} = ${abs}`)
    }
    if (parts.length === 0) return content
    return `${content} [dates: ${parts.join('; ')}]`
}

/**
 * Resolve "for a month now" style durations ourselves: the described date is
 * the duration BEFORE the memory's own date. Rendered at month grain for
 * anything a month or longer, because "a month now" is not a claim about a
 * specific day and the answerer quotes what it reads.
 */
function resolveDurationLocally(phrase: string, reference: Date): string | null {
    const m = new RegExp(DURATION_TO_NOW.source, 'i').exec(phrase)
    if (!m) return null
    const n = NUMBER_WORD[m[1].toLowerCase()] ?? Number(m[1])
    const days = UNIT_DAYS[m[2].toLowerCase()]
    if (!Number.isFinite(n) || n <= 0 || !days) return null
    const start = new Date(reference.getTime() - n * days * 86_400_000)
    const MONTHS_LOCAL = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December']
    const coarse = n * days >= 28
    return coarse
        ? `${MONTHS_LOCAL[start.getUTCMonth()]} ${start.getUTCFullYear()}`
        : `${MONTHS_LOCAL[start.getUTCMonth()]} ${start.getUTCDate()}, ${start.getUTCFullYear()}`
}

export const relativePhrasesIn = (content: string): string[] => {
    const out: string[] = []
    const seen = new Set<string>()
    for (const m of [...(content || '').matchAll(DURATION_TO_NOW),
        ...(content || '').matchAll(RELATIVE)]) {
        const k = m[0].toLowerCase()
        if (!seen.has(k)) {
            seen.add(k)
            out.push(m[0])
        }
    }
    return out
}
