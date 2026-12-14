/**
 * Deterministic parsing helpers for the SEC answer tools. Ported from the
 * validated benchmark (free_tools_eval.py) — same regexes, same tolerances.
 * Facts are emitted by the brain as lines like:
 *   "Apple Inc. (AAPL) — Net Income, FY2022: $99.80B [10-K]"
 */

const UNIT: Record<string, number> = { B: 1, M: 1e-3, K: 1e-6 }
const FACT_RE = /\(([A-Z]{1,5})\)\s*[—-]+\s*(.+?),\s*FY(20\d\d):\s*\$?(-?[\d,]+(?:\.\d+)?)\s*([BMK])/g
const FIG_RE = /\$?(-?[\d,]+(?:\.\d+)?)\s*([BMK])/g

export type Fact = {
    ticker: string
    metric: string
    year: string
    /** Normalized to billions for comparison. */
    value: number
    /** Original display form, e.g. "$99.80B". */
    display: string
}

export type ParsedQuestion = {
    ticker: string | null
    metric: string
    years: string[]
}

export function toBillions(val: string, unit: string): number {
    return parseFloat(val.replace(/,/g, '')) * (UNIT[unit] ?? 1)
}

export function parseFacts(contexts: string[]): Fact[] {
    const out: Fact[] = []
    for (const c of contexts) {
        for (const m of c.matchAll(FACT_RE)) {
            const [, ticker, metric, year, val, unit] = m
            out.push({ ticker, metric: metric.trim(), year, value: toBillions(val, unit), display: `$${val}${unit}` })
        }
    }
    return out
}

export function parseFigures(s: string): number[] {
    const out: number[] = []
    for (const m of s.matchAll(FIG_RE)) out.push(toBillions(m[1], m[2]))
    return out
}

export function parseQuestion(q: string): ParsedQuestion {
    const tk = q.match(/\(([A-Z]{1,5})\)/)
    const ticker = tk ? tk[1] : null
    const years = [...q.matchAll(/fiscal year (20\d\d)/g)].map((m) => m[1])
    let metric = ''
    if (tk) {
        const tail = q.slice((tk.index ?? 0) + tk[0].length)
        metric = tail.split(/\s+(?:for fiscal year|increase or decrease|from fiscal year)/)[0].replace(/^[\s,.-]+/, '').trim()
    }
    return { ticker, metric, years }
}

/** Fuzzy numeric equality — tolerant of rounding in reported figures. */
export function approx(a: number, b: number): boolean {
    return Math.abs(a - b) <= Math.max(0.02 * Math.max(Math.abs(a), Math.abs(b)), 0.01)
}

/** Select the fact matching (ticker, metric, year); metric match is substring-either-way. */
export function pickFact(facts: Fact[], ticker: string, metric: string, year: string): Fact | undefined {
    const ml = metric.toLowerCase()
    return facts.find((f) =>
        f.ticker === ticker &&
        f.year === year &&
        (f.metric.toLowerCase().includes(ml) || ml.includes(f.metric.toLowerCase())),
    )
}
