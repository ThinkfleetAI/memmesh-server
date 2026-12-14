/**
 * Build a GROUND-TRUTH finance QA set for the domain A/B/C benchmark.
 *
 * Pulls the SAME SEC EDGAR XBRL facts the `sec-edgar-facts` brain adapter seeds
 * (data.sec.gov companyfacts, latest annual 10-K, USD), so the gold answers are
 * real filings — not fabricated — and align with what the brain stored.
 *
 * Emits JSONL of {question, answer, category} that bench.py reads with
 * `--dataset-format qa`:
 *   - single-hop : a headline figure straight from a 10-K (tests fact recall)
 *   - reasoning  : a derived metric (net margin = net income / revenue) that a
 *                  cheap model needs the brain's PROCEDURE memory to get right
 *
 * Usage:
 *   npx tsx scripts/build-finance-qa.ts \
 *     --out=../thinkfleet-memory-engine/crates/eval/competitive/domains/finance_qa.jsonl \
 *     [--tickers=AAPL,MSFT,NVDA,...]
 */

const SEC_UA =
    process.env.SEC_USER_AGENT ??
    'ThinkFleet MemMesh benchmark-builder (admin@thinkfleet.ai)'

// Mega-caps that are unambiguously within the brain's top-200 coverage.
const DEFAULT_TICKERS = [
    'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL',
    'META', 'JPM', 'WMT', 'XOM', 'JNJ',
]

type SecUnitEntry = { end?: string; val?: number; fy?: number; fp?: string; form?: string }
type SecCompanyFacts = {
    entityName?: string
    facts?: { 'us-gaap'?: Record<string, { units?: Record<string, SecUnitEntry[]> }> }
}
type SecTicker = { cik_str: number; ticker: string; title: string }

// Same tag-candidate lists the seed adapter uses (newest naming first).
const REVENUE_TAGS = ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet']
const NET_INCOME_TAGS = ['NetIncomeLoss']
const ASSETS_TAGS = ['Assets']

function sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms))
}

/** Latest annual (10-K) USD entry for the first candidate tag that has data. */
function latestAnnual(
    gaap: Record<string, { units?: Record<string, SecUnitEntry[]> }>,
    tags: string[],
): SecUnitEntry | undefined {
    for (const tag of tags) {
        const usd = gaap[tag]?.units?.['USD']
        if (!usd?.length) continue
        const annual = usd
            .filter((e) => (e.form ?? '').startsWith('10-K') && typeof e.val === 'number' && !!e.fy)
            .sort((a, b) => (b.end ?? '').localeCompare(a.end ?? ''))
        if (annual[0]) return annual[0]
    }
    return undefined
}

function usd(v: number): string {
    const abs = Math.abs(v)
    if (abs >= 1e9) return `$${(v / 1e9).toFixed(2)} billion`
    if (abs >= 1e6) return `$${(v / 1e6).toFixed(2)} million`
    return `$${v.toLocaleString('en-US')}`
}

type QA = { question: string; answer: string; category: string }

async function main(): Promise<void> {
    const args = new Map<string, string>()
    for (const a of process.argv.slice(2)) {
        const m = a.match(/^--([^=]+)=(.*)$/)
        if (m) args.set(m[1], m[2])
    }
    const out = args.get('out')
    if (!out) throw new Error('--out=<path to finance_qa.jsonl> is required')
    const tickers = (args.get('tickers')?.split(',').map((t) => t.trim().toUpperCase()) ?? DEFAULT_TICKERS)

    const tickersRes = await fetch('https://www.sec.gov/files/company_tickers.json', {
        headers: { 'User-Agent': SEC_UA },
    })
    if (!tickersRes.ok) throw new Error(`SEC tickers ${tickersRes.status}`)
    const tickerMap = Object.values((await tickersRes.json()) as Record<string, SecTicker>)
    const byTicker = new Map(tickerMap.map((t) => [t.ticker.toUpperCase(), t]))

    const qas: QA[] = []
    for (const ticker of tickers) {
        const t = byTicker.get(ticker)
        if (!t) {
            console.error(`  skip ${ticker}: not found in SEC ticker map`)
            continue
        }
        const cik10 = String(t.cik_str).padStart(10, '0')
        const res = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`, {
            headers: { 'User-Agent': SEC_UA },
        })
        if (!res.ok) {
            console.error(`  skip ${ticker}: companyfacts ${res.status}`)
            await sleep(200)
            continue
        }
        const facts = (await res.json()) as SecCompanyFacts
        const gaap = facts.facts?.['us-gaap']
        const name = facts.entityName ?? t.title
        if (!gaap) { await sleep(200); continue }

        const rev = latestAnnual(gaap, REVENUE_TAGS)
        const ni = latestAnnual(gaap, NET_INCOME_TAGS)
        const assets = latestAnnual(gaap, ASSETS_TAGS)

        if (rev?.val != null && rev.fy) {
            qas.push({
                question: `According to ${name}'s SEC 10-K filing for fiscal year ${rev.fy}, what was its total revenue?`,
                answer: usd(rev.val),
                category: 'single-hop',
            })
        }
        if (ni?.val != null && ni.fy) {
            qas.push({
                question: `According to ${name}'s SEC 10-K filing for fiscal year ${ni.fy}, what was its net income?`,
                answer: usd(ni.val),
                category: 'single-hop',
            })
        }
        if (assets?.val != null && assets.fy) {
            qas.push({
                question: `According to ${name}'s SEC 10-K filing for fiscal year ${assets.fy}, what were its total assets?`,
                answer: usd(assets.val),
                category: 'single-hop',
            })
        }
        // Derived metric — needs the brain's net-margin PROCEDURE to compute
        // reliably from the two figures (same fiscal year).
        if (rev?.val && ni?.val != null && rev.fy && ni.fy === rev.fy && rev.val !== 0) {
            const margin = (ni.val / rev.val) * 100
            qas.push({
                question: `Based on ${name}'s fiscal ${rev.fy} SEC 10-K, what was its net profit margin (net income divided by total revenue), as a percentage?`,
                answer: `${margin.toFixed(1)}%`,
                category: 'reasoning',
            })
        }
        console.error(`  ${ticker} (${name}): ok`)
        await sleep(200) // SEC fair-access
    }

    const fs = await import('node:fs')
    const path = await import('node:path')
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, qas.map((q) => JSON.stringify(q)).join('\n') + '\n')
    const byCat = qas.reduce<Record<string, number>>((m, q) => ((m[q.category] = (m[q.category] ?? 0) + 1), m), {})
    console.error(`\nwrote ${qas.length} QA pairs → ${out}`)
    console.error(`categories: ${JSON.stringify(byCat)}`)
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
