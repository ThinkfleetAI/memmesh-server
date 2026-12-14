/**
 * Brain seeder — mint a PUBLIC brain from a public-knowledge dataset.
 *
 * A brain is metadata over a project's memory (brain.projectId is the only link
 * to content), so "generate a public brain from public knowledge" is four moves
 * this script does end to end against the public SaaS API — no engine internals:
 *
 *   1. FETCH   pull records from a public source (a pluggable adapter)
 *   2. INGEST  map each record to memory items and POST them to the project in
 *              batches (POST /v1/projects/:id/memory/bulk)
 *   3. CARD    create/patch the brain with a provenance+license Brain Card,
 *              a domain, a real version, and computed coverage
 *   4. PUBLISH flip it to PUBLISHED + PUBLIC so it lists in the catalog and is
 *              consumable over MCP
 *
 * Adding a source = adding one entry to SOURCES. The publish gate
 * (assertPublishable) requires domain + >=1 provenance entry with a license, so
 * each source declares its own provenance/license — that's the whole reason
 * "public" here means a specific, licensed source and not "scraped from the web".
 *
 * Usage:
 *   npx tsx scripts/seed-brain.ts \
 *     --base-url=http://localhost:3000 \
 *     --project-id=<dedicated project id> \
 *     --token=<API token with memory:write + brain write> \
 *     --source=openfda-drug-labels \
 *     --limit=500 \
 *     --publish
 *
 * For a broad finance brain (multi-year, all headline concepts):
 *   npx tsx scripts/seed-brain.ts --source=sec-edgar-facts \
 *     --limit=1000 --years=5 --base-url=... --project-id=... --token=... --publish
 * `--limit` = companies covered; `--years` = annual history per concept
 * (default 5). Each company yields up to (concepts × years) grounded facts.
 *
 * For a U.S. tax brain (Internal Revenue Code, IRC Title 26):
 *   npx tsx scripts/seed-brain.ts --source=us-tax-code \
 *     --limit=500 --offset=0 --base-url=... --project-id=... --token=... --publish
 * `--limit` = IRC sections covered; `--offset` chunks the ~2,100-section title
 * into resumable runs (offset 0, 500, 1000, …). Each § yields one citation-
 * anchored fact. Reasoning/procedures are a separate step — run
 * induce-brain-reasoning.ts with --domain="U.S. federal tax analysis" and
 * advisor/analyst personas afterward. Override the release point with
 * USC_TITLE26_URL.
 *
 * For a Kubernetes/DevOps brain (project documentation, CC-BY-4.0):
 *   npx tsx scripts/seed-brain.ts --source=kubernetes-docs \
 *     --limit=500 --offset=0 --base-url=... --project-id=... --token=... --publish
 * `--limit` = doc pages covered; `--offset` chunks the ~1,600-page docs tree into
 * resumable runs (offset 0, 500, 1000, …). Each page yields one grounded fact
 * (front-matter/shortcodes stripped, capped). Set GITHUB_TOKEN to lift the
 * GitHub API rate limit (optional; unauthenticated is fine at small --limit).
 * Reasoning/procedures are a separate step — run induce-brain-reasoning.ts with
 * --domain="Kubernetes operations & troubleshooting" afterward.
 *
 * For a legal-contracts brain (SEC EX-10 material-agreement exhibits, public):
 *   npx tsx scripts/seed-brain.ts --source=edgar-contracts \
 *     --limit=200 --offset=0 --base-url=... --project-id=... --token=... --publish
 * `--limit` = contract EXHIBITS covered; `--offset` is the EDGAR full-text-search
 * hit offset (resumable). Each EX-10 exhibit is fetched and chunked (~2500-char
 * clause chunks). Narrow the window with EDGAR_STARTDT / EDGAR_ENDDT (YYYY-MM-DD),
 * EDGAR_FORMS (default 8-K), EDGAR_QUERY.
 *
 * For an AWS architecture brain (Well-Architected pillars, summarized + cited):
 *   npx tsx scripts/seed-brain.ts --source=aws-well-architected \
 *     --limit=100 --base-url=... --project-id=... --token=... --publish
 * A curated in-code dataset — the six pillars' design principles/best practices
 * SUMMARIZED in our own words (never verbatim AWS docs), each with a sourceUrl
 * cite. No network fetch; `--limit`/`--offset` window the curated list.
 *
 * For a medical-coding brain (ICD-10-CM, CMS public domain):
 *   npx tsx scripts/seed-brain.ts --source=icd10cm \
 *     --limit=1000 --offset=0 --base-url=... --project-id=... --token=... --publish
 * `--limit` = ICD-10-CM codes covered; `--offset` chunks the ~97k-code set into
 * resumable runs. Each code → one `<code> — <description>` fact with chapter +
 * billable flag. Override the CMS release with ICD10CM_URL. ICD only — no
 * AMA-licensed CPT.
 *
 * Sources: openfda-drug-labels | sec-edgar-facts | us-tax-code | kubernetes-docs
 *          | edgar-contracts | aws-well-architected | icd10cm.
 * Env fallbacks: SEED_BRAIN_BASE_URL / SEED_BRAIN_PROJECT_ID / SEED_BRAIN_TOKEN.
 *
 * --dry-run fetches + maps + prints a sample and the would-be card, but writes
 * nothing. Idempotent on the brain: re-running reuses the existing slug and
 * re-patches the card; memory items are additive (the engine dedups on content).
 */

import { inflateRawSync } from 'node:zlib'
import * as fs from 'node:fs'

type Args = {
    baseUrl: string
    projectId: string
    token: string
    source: string
    limit: number
    offset: number
    brainExternalId?: string
    brainName?: string
    domain?: string
    version: string
    visibility: 'PUBLIC' | 'UNLISTED' | 'PRIVATE'
    publish: boolean
    dryRun: boolean
    /** Async ingest: POST /bulk/enqueue (durable queue, drained by workers)
     * instead of the synchronous /bulk. Lets a large seed run at full speed —
     * the API accepts instantly and a bounded worker pool does the writes. */
    async: boolean
    batchSize: number
    /** How many years of annual history to ingest per concept (finance). */
    years: number
    /** File path for a resumable-run cursor. When set, the seeder records the
     * last fully-ingested source offset here and resumes from it on restart —
     * so an interrupted long run picks up where it left off, no duplicates. */
    checkpoint?: string
}

/** One memory item in the shape POST /memory/bulk expects (CreateMemoryItemRequest). */
type SeedItem = {
    type: string
    content: string
    category?: string
    importance?: number
    source: string
    scope: string
    metadata?: Record<string, unknown>
    validFrom?: string
    // Divides this brain's content from ordinary working memory. Set by the
    // seeder to the brain's id before ingest, so a brain and its project's
    // other memory are cleanly separable.
    brainId?: string
    // Internal: absolute source-record index this item belongs to (e.g. the
    // company offset for SEC). Powers --checkpoint resumable runs; stripped
    // before the item is sent to /memory/bulk.
    _offset?: number
}

type Provenance = { source: string, license: string, url?: string }

/**
 * How this source's knowledge graph is built (see the two-brain skeleton design
 * doc). Bulk seeds must NOT fire the per-item claude-haiku extractor — that was
 * the cost bleed. Structured sources derive entities/edges deterministically.
 *   structural — deterministic schema→graph (no LLM). Default for structured data.
 *   ner        — local NER + rules (no API). For semi-structured text.
 *   llm        — the claude-haiku extractor. The ONLY mode that keeps LLM
 *                extraction on during ingest; use sparingly for hard free text.
 *   off        — no graph. Safe default when a source isn't wired to a builder yet.
 */
type GraphMode = 'structural' | 'ner' | 'llm' | 'off'

type Source = {
    /** Default catalog identity if the caller doesn't override. */
    defaultBrain: { externalId: string, name: string, domain: string }
    /** Goes verbatim onto card.provenance — license is the publish gate. */
    provenance: Provenance
    /** A short human note surfaced in the run log (e.g. "not medical advice"). */
    disclaimer?: string
    /**
     * KG build strategy for this source. Defaults to 'off' (no LLM extraction) so
     * a bulk seed can never accidentally trigger per-item claude-haiku calls.
     * Only 'llm' leaves the inline extractor enabled during ingest.
     */
    graphMode?: GraphMode
    /**
     * Yield mapped memory items until `limit` source records are consumed.
     * `offset` skips the first N records (resumable/chunked full-coverage runs).
     * `years` is how many years of history to pull where a source is time-series
     * (finance); sources without a time dimension ignore it.
     */
    fetchItems: (opts: { limit: number, offset: number, years: number, log: (m: string) => void }) => AsyncGenerator<SeedItem>
}

// ─── Sources ─────────────────────────────────────────────────────────────

const openFdaDrugLabels: Source = {
    defaultBrain: {
        externalId: 'fda-drug-labels',
        name: 'FDA Drug Labels',
        domain: 'healthcare',
    },
    provenance: {
        source: 'openFDA — Drug Product Labeling (SPL)',
        // U.S. government works are not subject to copyright; openFDA marks its
        // data CC0. This is the cleanest possible license for a sellable brain.
        license: 'CC0 1.0 (U.S. Government public domain)',
        url: 'https://open.fda.gov/apis/drug/label/',
    },
    disclaimer: 'Reference information extracted from FDA product labels. NOT medical advice.',
    async *fetchItems({ limit, log }) {
        // Drug labels have no annual time series — `years` doesn't apply here.
        // Label sections worth turning into retrievable facts, with readable
        // titles. Each (drug × section) becomes one memory item so retrieval and
        // build_context can surface section-level answers, not one opaque blob.
        const SECTIONS: Array<[key: string, title: string]> = [
            ['indications_and_usage', 'Indications & Usage'],
            ['dosage_and_administration', 'Dosage & Administration'],
            ['contraindications', 'Contraindications'],
            ['warnings', 'Warnings'],
            ['boxed_warning', 'Boxed Warning'],
            ['warnings_and_cautions', 'Warnings & Cautions'],
            ['adverse_reactions', 'Adverse Reactions'],
            ['drug_interactions', 'Drug Interactions'],
            ['use_in_specific_populations', 'Use in Specific Populations'],
            ['mechanism_of_action', 'Mechanism of Action'],
        ]
        const PAGE = 100
        const MAX_CONTENT = 1500
        let fetched = 0
        for (let skip = 0; fetched < limit; skip += PAGE) {
            const want = Math.min(PAGE, limit - fetched)
            const url = `https://api.fda.gov/drug/label.json?limit=${want}&skip=${skip}`
            const res = await fetch(url)
            if (!res.ok) {
                // openFDA returns 404 with a NOT_FOUND body when skip runs past
                // the result set — that's the natural end, not an error.
                if (res.status === 404) { log(`openFDA: reached end of results at skip=${skip}`); return }
                throw new Error(`openFDA ${res.status}: ${await res.text()}`)
            }
            const body = await res.json() as { results?: OpenFdaLabel[] }
            const results = body.results ?? []
            if (results.length === 0) return
            for (const label of results) {
                fetched++
                const brand = label.openfda?.brand_name?.[0]
                const generic = label.openfda?.generic_name?.[0]
                const drug = brand ?? generic
                if (!drug) continue // an unnamed label isn't retrievable knowledge
                const validFrom = parseEffectiveTime(label.effective_time)
                const subjectId = slug(drug)
                for (const [key, title] of SECTIONS) {
                    const raw = label[key]
                    const text = Array.isArray(raw) ? raw.join('\n').trim() : ''
                    if (!text) continue
                    yield {
                        type: 'fact',
                        // ADMIN_CREATED lands CONFIRMED (confidence 1.0) so it
                        // surfaces in brain search immediately, no review step.
                        source: 'admin_created',
                        scope: 'project',
                        importance: key === 'boxed_warning' ? 8 : 6,
                        category: 'drug-label',
                        content: `${drug} — ${title}\n${text.slice(0, MAX_CONTENT)}`,
                        validFrom,
                        metadata: {
                            subject: { kind: 'drug', externalId: subjectId },
                            section: key,
                            sectionTitle: title,
                            brandName: brand,
                            genericName: generic,
                            manufacturer: label.openfda?.manufacturer_name?.[0],
                            splSetId: label.set_id,
                            source: 'openFDA',
                            license: 'CC0-1.0',
                            sourceUrl: 'https://open.fda.gov/apis/drug/label/',
                        },
                    }
                }
            }
            if (results.length < want) return // last page
            await sleep(300) // stay well under openFDA's 240 req/min unauthenticated cap
        }
    },
}

type OpenFdaLabel = {
    set_id?: string
    effective_time?: string
    openfda?: {
        brand_name?: string[]
        generic_name?: string[]
        manufacturer_name?: string[]
    }
    [section: string]: unknown
}

// ─── SEC EDGAR (XBRL company facts) ──────────────────────────────────────
// Finance domain. SEC EDGAR data is a U.S. government work (public domain) — the
// same clean-license story as openFDA — and its XBRL "company facts" API gives
// structured, dated financial figures per company, ideal as retrievable facts.

// Logical concept → candidate us-gaap XBRL tags (newest naming first) + title.
// Filers use different tags across eras/industries, so we take the first tag
// that has data. `unit` selects the XBRL unit bucket and the display format:
//   money    → USD bucket, formatted $1.23B
//   perShare → 'USD/shares' bucket, formatted $1.23 per share
//   shares   → 'shares' bucket, formatted 1.23B shares
const SEC_CONCEPTS: Array<{
    title: string
    tags: string[]
    importance: number
    unit?: 'money' | 'perShare' | 'shares'
}> = [
    // Income statement
    { title: 'Revenue', tags: ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet'], importance: 8 },
    { title: 'Cost of Revenue', tags: ['CostOfRevenue', 'CostOfGoodsAndServicesSold'], importance: 5 },
    { title: 'Gross Profit', tags: ['GrossProfit'], importance: 6 },
    { title: 'Operating Income', tags: ['OperatingIncomeLoss'], importance: 7 },
    { title: 'Net Income', tags: ['NetIncomeLoss'], importance: 8 },
    { title: 'SG&A Expense', tags: ['SellingGeneralAndAdministrativeExpense'], importance: 4 },
    { title: 'R&D Expense', tags: ['ResearchAndDevelopmentExpense'], importance: 5 },
    { title: 'Diluted EPS', tags: ['EarningsPerShareDiluted'], importance: 7, unit: 'perShare' },
    { title: 'Basic EPS', tags: ['EarningsPerShareBasic'], importance: 5, unit: 'perShare' },
    { title: 'Diluted Shares Outstanding', tags: ['WeightedAverageNumberOfDilutedSharesOutstanding'], importance: 4, unit: 'shares' },
    // Balance sheet
    { title: 'Total Assets', tags: ['Assets'], importance: 7 },
    { title: 'Current Assets', tags: ['AssetsCurrent'], importance: 5 },
    { title: 'Total Liabilities', tags: ['Liabilities'], importance: 6 },
    { title: 'Current Liabilities', tags: ['LiabilitiesCurrent'], importance: 5 },
    { title: "Stockholders' Equity", tags: ['StockholdersEquity'], importance: 6 },
    { title: 'Cash & Equivalents', tags: ['CashAndCashEquivalentsAtCarryingValue'], importance: 6 },
    { title: 'Inventory', tags: ['InventoryNet'], importance: 4 },
    { title: 'Long-Term Debt', tags: ['LongTermDebtNoncurrent', 'LongTermDebt'], importance: 5 },
    // Cash flow
    { title: 'Operating Cash Flow', tags: ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'], importance: 6 },
    { title: 'Capital Expenditures', tags: ['PaymentsToAcquirePropertyPlantAndEquipment'], importance: 5 },
    { title: 'Dividends Paid', tags: ['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends'], importance: 4 },
]

// SEC fair-access requires every automated client to send a descriptive
// User-Agent (else 403). Override with SEC_USER_AGENT.
const SEC_UA = process.env.SEC_USER_AGENT ?? 'ThinkFleet MemMesh brain-seeder (admin@thinkfleet.ai)'

type SecUnitEntry = { start?: string, end?: string, val?: number, fy?: number, fp?: string, form?: string, filed?: string, frame?: string }
type SecCompanyFacts = {
    entityName?: string
    facts?: { 'us-gaap'?: Record<string, { units?: Record<string, SecUnitEntry[]> }> }
}
type SecTicker = { cik_str: number, ticker: string, title: string }

type Unit = 'money' | 'perShare' | 'shares'

// XBRL unit-bucket key for each logical unit. USD/shares is EPS; 'shares' is a
// share count; everything else is a plain USD figure.
const UNIT_BUCKET: Record<Unit, string> = { money: 'USD', perShare: 'USD/shares', shares: 'shares' }

function formatUsd(v: number): string {
    const abs = Math.abs(v)
    if (abs >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
    if (abs >= 1e6) return `$${(v / 1e6).toFixed(2)}M`
    if (abs >= 1e3) return `$${(v / 1e3).toFixed(1)}K`
    return `$${v.toFixed(0)}`
}

function formatCount(v: number): string {
    const abs = Math.abs(v)
    if (abs >= 1e9) return `${(v / 1e9).toFixed(2)}B`
    if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`
    if (abs >= 1e3) return `${(v / 1e3).toFixed(1)}K`
    return `${v.toFixed(0)}`
}

/** Human-readable value for a concept, per its unit. */
function formatValue(v: number, unit: Unit): string {
    if (unit === 'perShare') return `$${v.toFixed(2)} per share`
    if (unit === 'shares') return `${formatCount(v)} shares`
    return formatUsd(v)
}

/**
 * Up to `years` of annual (10-K) values for the first candidate tag that has
 * data, newest first. Dedupes by fiscal-period end date (companyfacts repeats a
 * year across filings as prior-period comparatives); for a restated end date we
 * keep the latest-filed value.
 */
function annualHistory(
    gaap: Record<string, { units?: Record<string, SecUnitEntry[]> }>,
    tags: string[],
    unit: Unit,
    years: number,
): SecUnitEntry[] {
    for (const tag of tags) {
        const bucket = gaap[tag]?.units?.[UNIT_BUCKET[unit]]
        if (!bucket?.length) continue
        const annual = bucket.filter(
            (e) => (e.form ?? '').startsWith('10-K') && typeof e.val === 'number' && !!e.fy && !!e.end
                // Annual periods only: a full-year figure spans ~a year. Instant
                // balance-sheet items have no `start`; income/cash-flow items do,
                // and we keep only the ~12-month span (drops embedded quarters).
                && (!e.start || spansAboutOneYear(e.start, e.end)),
        )
        // Keep the latest-filed entry per period-end (handles restatements + the
        // same year re-reported as a comparative in later filings).
        const byEnd = new Map<string, SecUnitEntry>()
        for (const e of annual) {
            const prev = byEnd.get(e.end!)
            if (!prev || (e.filed ?? '') > (prev.filed ?? '')) byEnd.set(e.end!, e)
        }
        const hist = [...byEnd.values()].sort((a, b) => (b.end ?? '').localeCompare(a.end ?? ''))
        if (hist.length) return hist.slice(0, years)
    }
    return []
}

/** True if [start,end] is roughly a fiscal year (300–400 days) — filters quarters. */
function spansAboutOneYear(start: string, end: string): boolean {
    const days = (Date.parse(end) - Date.parse(start)) / 86_400_000
    return days >= 300 && days <= 400
}

/**
 * The fiscal year an annual figure belongs to — derived from the period-END date,
 * NOT the XBRL `fy` field. companyfacts stamps every datapoint with the *filing's*
 * DocumentFiscalYearFocus, so a prior-year comparative carried in the latest 10-K
 * inherits the CURRENT filing's `fy`. Labeling by `fy` therefore mislabels 2–3
 * years of history as the same fiscal year and produces conflicting duplicate
 * facts (e.g. four different "Net Income FY2025" values). The calendar year the
 * fiscal period ends is the true, one-per-period fiscal-year label (Apple FY ends
 * Sep 2025 → FY2025; Brady FY ends Jul 2025 → FY2025; Walmart FY ends Jan 2025 →
 * FY2025 — matches how issuers name the year). Falls back to `fy` if `end` is absent.
 */
function fiscalYearFromEnd(end: string | undefined, fallbackFy: number | undefined): number | undefined {
    if (end && /^\d{4}/.test(end)) return Number(end.slice(0, 4))
    return fallbackFy
}

const secEdgarFacts: Source = {
    // Structured XBRL — company/sector/metric entities+edges are derivable from
    // the fields (P1 structural-KG builder). No LLM extraction on ingest.
    graphMode: 'structural',
    defaultBrain: {
        externalId: 'sec-financial-facts',
        name: 'SEC Financial Facts',
        domain: 'finance',
    },
    provenance: {
        source: 'SEC EDGAR — XBRL company facts (data.sec.gov)',
        license: 'Public domain (U.S. Government work; SEC EDGAR data is not copyrighted)',
        url: 'https://www.sec.gov/search-filings/edgar-application-programming-interfaces',
    },
    disclaimer: 'Reference financial figures extracted from SEC filings. NOT investment advice.',
    // `limit` here is the number of COMPANIES to cover; each yields several
    // headline financial facts across `years` of annual history.
    async *fetchItems({ limit, offset, years, log }) {
        const tickersRes = await fetch('https://www.sec.gov/files/company_tickers.json', {
            headers: { 'User-Agent': SEC_UA },
        })
        if (!tickersRes.ok) throw new Error(`SEC tickers ${tickersRes.status}: ${await tickersRes.text()}`)
        const tickerMap = (await tickersRes.json()) as Record<string, SecTicker>
        // Offset lets a full run be split into resumable chunks (offset 0, 2000,
        // 4000, …) so covering ALL filers never blows the CI job limit.
        const companies = Object.values(tickerMap).slice(offset, offset + limit)
        log(`SEC: covering ${companies.length} companies (offset ${offset}) × ${SEC_CONCEPTS.length} concepts × up to ${years}y`)

        let processed = 0
        let emitted = 0
        for (const c of companies) {
            processed++
            const cik10 = String(c.cik_str).padStart(10, '0')
            const url = `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`
            const res = await fetch(url, { headers: { 'User-Agent': SEC_UA } })
            if (!res.ok) {
                // Many CIKs (funds, shells) have no XBRL facts — skip, don't fail.
                if (res.status === 404) { await sleep(120); continue }
                // Transient rate-limit/5xx: back off and skip rather than abort a
                // long run over one bad response.
                if (res.status === 429 || res.status >= 500) { log(`SEC ${res.status} for ${c.ticker} — backing off`); await sleep(1000); continue }
                throw new Error(`SEC companyfacts ${res.status} for ${c.ticker}: ${await res.text()}`)
            }
            const facts = (await res.json()) as SecCompanyFacts
            const gaap = facts.facts?.['us-gaap']
            const name = facts.entityName ?? c.title
            if (gaap) {
                for (const concept of SEC_CONCEPTS) {
                    const unit: Unit = concept.unit ?? 'money'
                    // One memory item per (company × concept × fiscal year), so
                    // multi-year and trend questions resolve to a specific figure.
                    for (const e of annualHistory(gaap, concept.tags, unit, years)) {
                        if (typeof e.val !== 'number') continue
                        // Derive fiscal year from the period-end, not the filing's
                        // `fy` (see fiscalYearFromEnd) — prevents comparatives from
                        // being mislabeled and duplicated onto the current FY.
                        const fy = fiscalYearFromEnd(e.end, e.fy)
                        emitted++
                        yield {
                            type: 'fact',
                            source: 'admin_created',
                            scope: 'project',
                            // Absolute company index for --checkpoint resume.
                            _offset: offset + processed - 1,
                            importance: concept.importance,
                            category: 'sec-financials',
                            content: `${name} (${c.ticker}) — ${concept.title}, FY${fy}: ${formatValue(e.val, unit)} [${e.form}]`,
                            validFrom: e.end ? `${e.end}T00:00:00.000Z` : undefined,
                            metadata: {
                                subject: { kind: 'company', externalId: c.ticker },
                                company: name,
                                ticker: c.ticker,
                                cik: cik10,
                                concept: concept.title,
                                fiscalYear: fy,
                                fiscalPeriod: e.fp,
                                periodEnd: e.end,
                                form: e.form,
                                filed: e.filed,
                                unit,
                                value: e.val,
                                // Keep valueUsd for money concepts (back-compat with
                                // any consumer that reads it); omit for non-USD units.
                                ...(unit === 'money' ? { valueUsd: e.val } : {}),
                                source: 'SEC EDGAR',
                                license: 'public-domain',
                                sourceUrl: url,
                            },
                        }
                    }
                }
            }
            if (processed % 25 === 0) log(`SEC: ${processed}/${companies.length} companies, ${emitted} facts…`)
            await sleep(130) // SEC fair-access: well under 10 req/s
        }
        log(`SEC: processed ${processed} companies, emitted ${emitted} facts`)
    },
}

// ─── U.S. Code Title 26 — Internal Revenue Code (USLM XML) ───────────────
// Tax/CPA domain. The U.S. Code is a U.S. Government work → public domain, the
// same clean-license footing as SEC/openFDA. The official machine-readable form
// is USLM XML published as versioned "release points" by the House OLRC
// (uscode.house.gov/download). Each IRC section (§) becomes ONE citation-
// anchored fact; the operative statutory text (not the amendment-history notes)
// is the retrievable content. Reasoning/procedures come from the separate
// induce-brain-reasoning.ts step, so the facts here never fabricate a tax
// conclusion — they are the code text, cited.

// Current Title 26 release point (versioned by the last Public Law incorporated;
// newer ones appear at https://uscode.house.gov/download). No API key required.
// Override with USC_TITLE26_URL to pin a different release point.
const USC_TITLE26_URL = process.env.USC_TITLE26_URL
    ?? 'https://uscode.house.gov/download/releasepoints/us/pl/119/102not101/xml_usc26@119-102not101.zip'

// uscode.house.gov is a public site but still expects a descriptive UA on
// automated clients; override with USC_USER_AGENT.
const USC_UA = process.env.USC_USER_AGENT ?? 'ThinkFleet MemMesh brain-seeder (admin@thinkfleet.ai)'

// Keep each section fact to a readable, retrieval-friendly chunk. Big sections
// (e.g. §1, §7701) run into hundreds of KB with all subsections + tables; the
// cap captures the operative opening and marks truncation honestly.
const IRC_MAX_CONTENT = 2500

/**
 * Fetch the Title 26 release-point archive and inflate its single USLM XML
 * entry. The archive is one deflate-compressed member (`usc26.xml`) written with
 * a streaming data descriptor, so the local-file-header sizes are zero — we skip
 * past the header and raw-inflate the deflate stream (Node's inflateRaw stops at
 * the stream end and tolerates the trailing descriptor + central directory).
 */
async function fetchTitle26Xml(log: (m: string) => void): Promise<string> {
    log(`us-tax-code: downloading Title 26 USLM XML — ${USC_TITLE26_URL}`)
    const res = await fetch(USC_TITLE26_URL, { headers: { 'User-Agent': USC_UA } })
    if (!res.ok) throw new Error(`uscode.house.gov ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const zip = Buffer.from(await res.arrayBuffer())
    if (zip.readUInt32LE(0) !== 0x04034B50) throw new Error('us-tax-code: not a zip (bad local-header signature)')
    if (zip.readUInt16LE(8) !== 8) throw new Error(`us-tax-code: unexpected zip compression method ${zip.readUInt16LE(8)} (want deflate)`)
    const nameLen = zip.readUInt16LE(26)
    const extraLen = zip.readUInt16LE(28)
    const dataStart = 30 + nameLen + extraLen
    const xml = inflateRawSync(zip.subarray(dataStart)).toString('utf8')
    log(`us-tax-code: inflated ${(xml.length / 1e6).toFixed(1)}MB of USLM XML`)
    return xml
}

/**
 * Byte ranges of every top-level <section> in the USLM document, matched with a
 * balanced open/close walk. USLM sections don't nest, but notes can embed quoted
 * <section> elements (amendment text) — those are dropped later by identifier.
 */
function sectionRanges(xml: string): Array<[number, number]> {
    const toks: Array<{ pos: number, open: boolean }> = []
    let m: RegExpExecArray | null
    const openRe = /<section\b/g
    while ((m = openRe.exec(xml))) toks.push({ pos: m.index, open: true })
    const closeRe = /<\/section>/g
    while ((m = closeRe.exec(xml))) toks.push({ pos: m.index, open: false })
    toks.sort((a, b) => a.pos - b.pos)
    const ranges: Array<[number, number]> = []
    const stack: number[] = []
    for (const t of toks) {
        if (t.open) { stack.push(t.pos) }
        else {
            const start = stack.pop()
            if (start !== undefined && stack.length === 0) ranges.push([start, t.pos + '</section>'.length])
        }
    }
    return ranges
}

/** Strip USLM markup to a single readable line and decode common entities. */
function uslmText(fragment: string): string {
    return fragment
        .replace(/<[^>]+>/g, ' ')
        .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => codePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d) => codePoint(parseInt(d, 10)))
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, '\'')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim()
}

function codePoint(n: number): string {
    try { return Number.isFinite(n) ? String.fromCodePoint(n) : '' }
    catch { return '' }
}

/** Map one USLM <section>…</section> segment to a citation-anchored fact. */
function mapIrcSection(seg: string): SeedItem | null {
    const open = seg.match(/^<section\b[^>]*>/)?.[0] ?? ''
    const identifier = open.match(/\bidentifier="([^"]+)"/)?.[1] ?? ''
    const status = open.match(/\bstatus="([^"]+)"/)?.[1]

    // Section number: prefer the <num value="…"> attribute (clean: "179",
    // "280F"), fall back to the num text ("§ 179." → "179").
    const numMatch = seg.match(/<num\b([^>]*)>([\s\S]*?)<\/num>/)
    const valueAttr = numMatch?.[1]?.match(/\bvalue="([^"]*)"/)?.[1]
    const section = (valueAttr || uslmText(numMatch?.[2] ?? '').replace(/^§\s*/, '').replace(/\.\s*$/, '')).trim()
    if (!section) return null

    // The section's own catchline is the first <heading> — but only when it
    // precedes any body element (guards against grabbing a subsection heading
    // from a section that has no catchline of its own).
    const headMatch = seg.match(/<heading\b[^>]*>([\s\S]*?)<\/heading>/)
    let heading = ''
    if (headMatch && headMatch.index !== undefined) {
        const before = seg.slice(0, headMatch.index)
        if (!/<(subsection|paragraph|subparagraph|clause|content|chapeau|continuation)\b/.test(before)) {
            heading = uslmText(headMatch[1])
        }
    }

    // Operative text = everything before the section's <notes> (source credits /
    // amendment history). Repealed/reserved sections have no operative body, so
    // fall back to the whole section (the repeal note IS the reference content).
    let body = seg.replace(/^<section\b[^>]*>/, '')
    const notesAt = body.search(/<notes\b/)
    const operative = notesAt >= 0 ? body.slice(0, notesAt) : body
    const stripLeading = (s: string): string => {
        let out = s
        if (numMatch) out = out.replace(numMatch[0], '')
        if (heading && headMatch) out = out.replace(headMatch[0], '')
        return uslmText(out)
    }
    let text = stripLeading(operative)
    if (!text) text = stripLeading(body) // repealed/reserved: notes are all there is
    if (!text && !heading) return null // nothing retrievable

    let truncated = false
    if (text.length > IRC_MAX_CONTENT) {
        text = `${text.slice(0, IRC_MAX_CONTENT).trimEnd()}…`
        truncated = true
    }

    const cite = `IRC § ${section}`
    const content = `${cite}${heading ? ` — ${heading}` : ''}: ${text || '(no operative text; see status)'}`
    return {
        type: 'fact',
        // ADMIN_CREATED lands CONFIRMED (confidence 1.0) — surfaces in brain
        // search immediately, no review step.
        source: 'admin_created',
        scope: 'project',
        importance: status ? 2 : 6, // repealed/renumbered/reserved rank low
        category: 'tax-code',
        content,
        metadata: {
            // One subject per section → coverage counts distinct IRC sections.
            subject: { kind: 'irc-section', externalId: `irc-${slug(section)}` },
            citation: `26 U.S.C. § ${section}`,
            shortCitation: cite,
            title: 26,
            section,
            heading: heading || undefined,
            status: status || undefined,
            identifier: identifier || undefined,
            truncated: truncated || undefined,
            source: 'U.S. Code Title 26 (Internal Revenue Code)',
            license: 'public-domain',
            sourceUrl: USC_TITLE26_URL,
        },
    }
}

const usTaxCode: Source = {
    defaultBrain: {
        externalId: 'us-tax-code',
        name: 'U.S. Tax Code (IRC Title 26)',
        domain: 'tax',
    },
    provenance: {
        source: 'U.S. Code Title 26 (Internal Revenue Code) — uscode.house.gov',
        license: 'Public domain (U.S. Government work)',
        url: USC_TITLE26_URL,
    },
    disclaimer: 'Reference to the Internal Revenue Code and IRS materials. NOT tax advice; verify against the current tax year.',
    // `limit` = number of IRC sections to cover; `offset` chunks the ~2,100-
    // section title into resumable runs. `years` doesn't apply (no time series).
    async *fetchItems({ limit, offset, log }) {
        const xml = await fetchTitle26Xml(log)
        // Keep only true top-level IRC sections: identifier /us/usc/t26/sNNN with
        // no further path segment. Quoted/embedded <section>s in notes are dropped.
        const topLevel = sectionRanges(xml).filter(([s]) =>
            /\bidentifier="\/us\/usc\/t26\/s[^"/]+"/.test(xml.slice(s, s + 400)),
        )
        log(`us-tax-code: ${topLevel.length} IRC sections; emitting up to ${limit} from offset ${offset}`)
        let emitted = 0
        let skipped = 0
        for (let i = offset; i < topLevel.length && emitted < limit; i++) {
            try {
                const item = mapIrcSection(xml.slice(topLevel[i][0], topLevel[i][1]))
                if (!item) { skipped++; continue }
                emitted++
                yield item
            }
            catch (err) {
                // Fail-soft: one malformed section never aborts a long run.
                skipped++
                log(`us-tax-code: skipped a section (${err instanceof Error ? err.message : String(err)})`)
            }
        }
        log(`us-tax-code: emitted ${emitted} section facts (${skipped} skipped/empty)`)
    },
}

// ─── Kubernetes docs (kubernetes/website) ────────────────────────────────
// DevOps domain. The Kubernetes documentation (content/en/docs) is licensed
// CC-BY-4.0 — permissive but attribution-required, so we keep the canonical
// kubernetes.io source URL on every fact's metadata. Pages are Hugo markdown:
// YAML front-matter + prose + code blocks + Hugo shortcodes ({{< … >}}). We
// strip the scaffolding and keep the readable prose/code as one grounded
// reference fact per page. KEPs (kubernetes/enhancements, Apache-2.0) are a
// natural follow-up source — kept separate so provenance/license stays 1:1.

const K8S_WEBSITE_REPO = 'kubernetes/website'
const K8S_WEBSITE_BRANCH = 'main'
const K8S_DOCS_PREFIX = 'content/en/docs/'
// Keep each page fact to a readable, retrieval-friendly chunk; long pages are
// truncated and marked honestly (metadata.truncated).
const K8S_MAX_CONTENT = 2500
// GitHub's tree API requires a descriptive User-Agent. A token (GITHUB_TOKEN)
// lifts the low unauthenticated core-API rate limit but is OPTIONAL: we make one
// tree call, then pull page bodies from raw.githubusercontent.com (a CDN host,
// not the rate-limited core API), so small runs work with no token at all.
const GH_UA = process.env.GITHUB_USER_AGENT ?? 'ThinkFleet MemMesh brain-seeder (admin@thinkfleet.ai)'

type GitTree = { truncated?: boolean, tree?: Array<{ path?: string, type?: string, size?: number }> }

function ghHeaders(): Record<string, string> {
    const h: Record<string, string> = { 'User-Agent': GH_UA, 'Accept': 'application/vnd.github+json' }
    const token = process.env.GITHUB_TOKEN
    if (token) h.Authorization = `Bearer ${token}`
    return h
}

function stripQuotes(s: string): string {
    return s.replace(/^["']|["']$/g, '').trim()
}

/** Front-matter `title:`, else a humanized fallback from the file path. */
function k8sTitle(frontMatter: string, path: string): string {
    const m = frontMatter.match(/^title:\s*(.+?)\s*$/m)
    if (m) return stripQuotes(m[1])
    const base = path.replace(/\.md$/, '').split('/').pop() ?? path
    const seg = base === '_index' ? (path.replace(/\/_index\.md$/, '').split('/').pop() ?? base) : base
    return seg.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/**
 * Canonical kubernetes.io URL for a docs page path (CC-BY attribution target).
 *   content/en/docs/concepts/architecture/cloud-controller.md
 *     → https://kubernetes.io/docs/concepts/architecture/cloud-controller/
 *   …/architecture/_index.md → …/architecture/
 */
function k8sDocUrl(path: string): string {
    const rel = path
        .replace(/^content\/en\//, '')
        .replace(/\.md$/, '')
        .replace(/\/?_index$/, '')
    return `https://kubernetes.io/${rel}/`.replace(/\/{2,}$/, '/')
}

/**
 * Strip Hugo/Markdown scaffolding down to readable prose + code:
 *  - YAML front-matter (leading --- … ---), returning its title
 *  - HTML comments (<!-- overview -->, <!-- body -->)
 *  - Hugo shortcodes {{< … >}} / {{% … %}} — but keep the visible `text=` value
 *    of inline glossary shortcodes so sentences stay grammatical
 * Markdown headings, prose and fenced code blocks are preserved.
 */
function stripHugo(raw: string, path: string): { title: string, body: string } {
    let fm = ''
    let text = raw
    const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
    if (fmMatch) { fm = fmMatch[1]; text = raw.slice(fmMatch[0].length) }
    const title = k8sTitle(fm, path)
    const body = text
        // inline glossary shortcodes → their human-readable text
        .replace(/\{\{[<%]\s*glossary_(?:tooltip|definition)[^>%]*?text="([^"]*)"[^>%]*?[>%]\}\}/g, '$1')
        // every other shortcode (paired or self-closing) → drop
        .replace(/\{\{[<%][\s\S]*?[>%]\}\}/g, '')
        // HTML comments
        .replace(/<!--[\s\S]*?-->/g, '')
        // collapse runs of blank lines left behind
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    return { title, body }
}

const kubernetesDocs: Source = {
    defaultBrain: {
        externalId: 'kubernetes-docs',
        name: 'Kubernetes Brain',
        domain: 'devops',
    },
    provenance: {
        source: 'Kubernetes Documentation (kubernetes/website)',
        license: 'CC-BY-4.0',
        url: 'https://kubernetes.io/docs/',
    },
    disclaimer: 'Reference material from the Kubernetes project documentation. Verify against your cluster version.',
    // `limit` = number of doc pages to cover; `offset` chunks the ~1,600-page
    // docs tree into resumable runs. `years` doesn't apply (no time series).
    async *fetchItems({ limit, offset, log }) {
        const treeUrl = `https://api.github.com/repos/${K8S_WEBSITE_REPO}/git/trees/${K8S_WEBSITE_BRANCH}?recursive=1`
        log(`kubernetes-docs: listing ${K8S_WEBSITE_REPO} tree${process.env.GITHUB_TOKEN ? ' (authenticated)' : ' (unauthenticated)'}`)
        const treeRes = await fetch(treeUrl, { headers: ghHeaders() })
        if (!treeRes.ok) {
            const hint = treeRes.status === 403 || treeRes.status === 429
                ? ' — GitHub API rate limit; set GITHUB_TOKEN to raise it'
                : ''
            throw new Error(`GitHub tree ${treeRes.status}${hint}: ${(await treeRes.text()).slice(0, 200)}`)
        }
        const tree = (await treeRes.json()) as GitTree
        if (tree.truncated) log('kubernetes-docs: WARNING — GitHub truncated the tree; some pages will be missing')
        const pages = (tree.tree ?? [])
            .filter((e) => e.type === 'blob' && (e.path ?? '').startsWith(K8S_DOCS_PREFIX) && (e.path ?? '').endsWith('.md'))
            .map((e) => e.path as string)
            .sort() // stable order → deterministic offset/limit chunking
        log(`kubernetes-docs: ${pages.length} doc pages; emitting up to ${limit} from offset ${offset}`)

        let emitted = 0
        let skipped = 0
        for (let i = offset; i < pages.length && emitted < limit; i++) {
            const path = pages[i]
            try {
                const rawUrl = `https://raw.githubusercontent.com/${K8S_WEBSITE_REPO}/${K8S_WEBSITE_BRANCH}/${path}`
                const res = await fetch(rawUrl, { headers: { 'User-Agent': GH_UA } })
                if (!res.ok) {
                    // Transient rate-limit/5xx: back off; one bad page never aborts.
                    if (res.status === 429 || res.status >= 500) { log(`kubernetes-docs: ${res.status} for ${path} — backing off`); await sleep(1000) }
                    skipped++
                    continue
                }
                const { title, body } = stripHugo(await res.text(), path)
                if (!body) { skipped++; continue } // e.g. a bare _index landing page with no prose
                let text = body
                let truncated = false
                if (text.length > K8S_MAX_CONTENT) { text = `${text.slice(0, K8S_MAX_CONTENT).trimEnd()}…`; truncated = true }
                const docPath = path.replace(/^content\/en\/docs\//, '').replace(/\.md$/, '')
                emitted++
                yield {
                    type: 'fact',
                    // ADMIN_CREATED lands CONFIRMED (confidence 1.0) — surfaces in
                    // brain search immediately, no review step.
                    source: 'admin_created',
                    scope: 'project',
                    importance: 6,
                    category: 'k8s-docs',
                    content: `Kubernetes — ${title}\n${text}`,
                    metadata: {
                        // One subject per page → coverage counts distinct doc pages.
                        subject: { kind: 'k8s-doc', externalId: `k8s-${slug(docPath)}` },
                        docPath: path,
                        title,
                        sourceUrl: k8sDocUrl(path),
                        githubUrl: `https://github.com/${K8S_WEBSITE_REPO}/blob/${K8S_WEBSITE_BRANCH}/${path}`,
                        truncated: truncated || undefined,
                        source: 'Kubernetes Documentation (kubernetes/website)',
                        license: 'CC-BY-4.0',
                    },
                }
                await sleep(80) // be polite to raw.githubusercontent.com
            }
            catch (err) {
                // Fail-soft: one unreachable/malformed page never aborts a long run.
                skipped++
                log(`kubernetes-docs: skipped ${path} (${err instanceof Error ? err.message : String(err)})`)
            }
        }
        log(`kubernetes-docs: emitted ${emitted} page facts (${skipped} skipped/empty)`)
    },
}

// ─── SEC EDGAR material-contract exhibits (EX-10) ────────────────────────
// Legal domain. Reuses the EDGAR public-filing footing of secEdgarFacts (SEC
// data is a U.S. Government work → public domain), but pulls PROSE not XBRL: the
// EX-10.x material-contract exhibits attached to filings. We query EDGAR's
// full-text search (efts.sec.gov) — which indexes each exhibit DOCUMENT
// separately and reports its exhibit type — keep the hits whose file_type is
// EX-10.*, fetch the exhibit HTML from the Archives, strip it to text, and chunk
// it into clause-sized memory items. Reasoning/procedures are a separate step
// (induce-brain-reasoning.ts); the facts here are just the cited clause text.

const EDGAR_FTS = 'https://efts.sec.gov/LATEST/search-index'
// Chunk each contract into readable clause-sized pieces, broken on legal
// SECTION/ARTICLE headings where present, and cap the number of chunks so a
// single 200-page credit agreement can't dominate a run.
const EDGAR_MAX_CONTENT = 2500
const EDGAR_MAX_CHUNKS = 8

type EdgarFtsHit = {
    _id: string
    _source?: {
        file_type?: string
        form?: string
        file_date?: string
        ciks?: string[]
        display_names?: string[]
    }
}
type EdgarFtsResponse = { hits?: { hits?: EdgarFtsHit[] } }

/** Strip HTML/SGML exhibit markup to a single readable text blob. */
function htmlToText(html: string): string {
    return html
        .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => codePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d) => codePoint(parseInt(d, 10)))
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, '\'')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim()
}

/**
 * Split a contract into <=`size` chunks, preferring legal SECTION/ARTICLE
 * boundaries so a chunk is a coherent clause; falls back to fixed-size slices for
 * unstructured text. Capped at `maxChunks`.
 */
function splitContract(text: string, size: number, maxChunks: number): string[] {
    const parts = text
        .split(/(?=\b(?:SECTION|ARTICLE)\s+(?:[0-9]+|[IVXLC]+)\b)/)
        .map((s) => s.trim())
        .filter(Boolean)
    const segs = parts.length > 1 ? parts : [text]
    const out: string[] = []
    for (const seg of segs) {
        for (let i = 0; i < seg.length && out.length < maxChunks; i += size) {
            out.push(seg.slice(i, i + size))
        }
        if (out.length >= maxChunks) break
    }
    return out
}

const edgarContracts: Source = {
    defaultBrain: {
        externalId: 'edgar-contracts',
        name: 'Legal Contracts Brain',
        domain: 'legal',
    },
    provenance: {
        source: 'SEC EDGAR — material contract exhibits (EX-10)',
        license: 'Public domain (U.S. Government filing)',
        url: 'https://www.sec.gov/cgi-bin/browse-edgar',
    },
    disclaimer: 'Reference clauses from public SEC filings. NOT legal advice.',
    // `limit` = number of EX-10 contract EXHIBITS to cover (each yields several
    // clause chunks); `offset` is the full-text-search hit offset (resumable).
    async *fetchItems({ limit, offset, log }) {
        const now = new Date()
        const enddt = process.env.EDGAR_ENDDT ?? now.toISOString().slice(0, 10)
        const startFrom = new Date(now)
        startFrom.setFullYear(startFrom.getFullYear() - 2)
        const startdt = process.env.EDGAR_STARTDT ?? startFrom.toISOString().slice(0, 10)
        const q = process.env.EDGAR_QUERY ?? '"agreement"'
        const forms = process.env.EDGAR_FORMS ?? '8-K'
        const PAGE = 100 // EDGAR FTS returns up to 100 hits per page
        log(`edgar-contracts: EDGAR full-text search q=${q} forms=${forms} ${startdt}..${enddt}`)

        let from = offset
        let contracts = 0
        let scanned = 0
        let stalls = 0
        while (contracts < limit) {
            const url = `${EDGAR_FTS}?q=${encodeURIComponent(q)}&forms=${encodeURIComponent(forms)}&startdt=${startdt}&enddt=${enddt}&from=${from}`
            const res = await fetch(url, { headers: { 'User-Agent': SEC_UA } })
            if (!res.ok) {
                // Transient rate-limit/5xx: back off and retry the same page a few
                // times before giving up (never abort a long run over one blip).
                if ((res.status === 429 || res.status >= 500) && stalls < 5) { stalls++; log(`edgar-contracts: FTS ${res.status} — backing off (${stalls}/5)`); await sleep(1500); continue }
                throw new Error(`EDGAR FTS ${res.status}: ${(await res.text()).slice(0, 200)}`)
            }
            let body: EdgarFtsResponse
            try { body = (await res.json()) as EdgarFtsResponse }
            catch { if (stalls < 5) { stalls++; log('edgar-contracts: FTS returned non-JSON — backing off'); await sleep(1500); continue } else throw new Error('edgar-contracts: FTS kept returning non-JSON') }
            stalls = 0
            const hits = body.hits?.hits ?? []
            if (hits.length === 0) { log(`edgar-contracts: no more FTS hits at from=${from}`); break }
            for (const hit of hits) {
                if (contracts >= limit) break
                const src = hit._source ?? {}
                if (!/^EX-10/i.test(src.file_type ?? '')) continue // keep only material-contract exhibits
                try {
                    const [adsh, filename] = hit._id.split(':')
                    if (!adsh || !filename) continue
                    const cik = String(src.ciks?.[0] ?? '').replace(/^0+/, '')
                    const accNoDash = adsh.replace(/-/g, '')
                    const docUrl = `https://www.sec.gov/Archives/edgar/data/${cik}/${accNoDash}/${filename}`
                    const dres = await fetch(docUrl, { headers: { 'User-Agent': SEC_UA } })
                    if (!dres.ok) { if (dres.status === 429 || dres.status >= 500) await sleep(1000); continue }
                    const text = htmlToText(await dres.text())
                    if (text.length < 200) continue // not a real contract body (stub/cover page)
                    const filer = (src.display_names?.[0] ?? '').replace(/\s*\(CIK.*$/, '').trim() || cik
                    const exhibitType = src.file_type ?? 'EX-10'
                    const chunks = splitContract(text, EDGAR_MAX_CONTENT, EDGAR_MAX_CHUNKS)
                    if (chunks.length === 0) continue
                    contracts++
                    const subjectId = `edgar-${accNoDash}-${slug(exhibitType)}`
                    for (let ci = 0; ci < chunks.length; ci++) {
                        yield {
                            type: 'fact',
                            // ADMIN_CREATED lands CONFIRMED (confidence 1.0) — surfaces
                            // in brain search immediately, no review step.
                            source: 'admin_created',
                            scope: 'project',
                            importance: 6,
                            category: 'legal-clause',
                            content: `${filer} — ${exhibitType}${chunks.length > 1 ? ` (part ${ci + 1}/${chunks.length})` : ''}\n${chunks[ci]}`,
                            validFrom: src.file_date ? `${src.file_date}T00:00:00.000Z` : undefined,
                            metadata: {
                                // One subject per exhibit → coverage counts contracts.
                                subject: { kind: 'contract', externalId: subjectId },
                                subjectName: filer,
                                filer,
                                exhibitType,
                                accession: adsh,
                                cik,
                                form: src.form,
                                fileDate: src.file_date,
                                chunk: ci + 1,
                                chunks: chunks.length,
                                source: 'SEC EDGAR',
                                license: 'public-domain',
                                sourceUrl: docUrl,
                            },
                        }
                    }
                    await sleep(150) // SEC fair-access: well under 10 req/s
                }
                catch (err) {
                    // Fail-soft: one unreachable/malformed exhibit never aborts a run.
                    log(`edgar-contracts: skipped ${hit._id} (${err instanceof Error ? err.message : String(err)})`)
                }
                scanned++
            }
            from += PAGE
            await sleep(200)
        }
        log(`edgar-contracts: emitted ${contracts} contracts (scanned ${scanned} EX-10 hits)`)
    },
}

// ─── AWS Well-Architected Framework (summarized + cited) ─────────────────
// Cloud domain. The AWS Well-Architected docs are copyrighted AWS reference
// material, so we do NOT wholesale-copy them. Instead this is a curated in-code
// dataset: the six pillars and their design principles/best practices SUMMARIZED
// in our own words, each carrying the canonical AWS pillar URL as a sourceUrl
// cite and a `summarized: true` flag on metadata. No network fetch — this keeps
// the licensing story clean (attribution + short original summaries) and makes
// the adapter fully reproducible offline. Verify against current AWS docs.

const AWS_WA_LANDING = 'https://aws.amazon.com/architecture/well-architected/'
const AWS_WA_OPS = 'https://docs.aws.amazon.com/wellarchitected/latest/operational-excellence-pillar/welcome.html'
const AWS_WA_SEC = 'https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html'
const AWS_WA_REL = 'https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html'
const AWS_WA_PERF = 'https://docs.aws.amazon.com/wellarchitected/latest/performance-efficiency-pillar/welcome.html'
const AWS_WA_COST = 'https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/welcome.html'
const AWS_WA_SUS = 'https://docs.aws.amazon.com/wellarchitected/latest/sustainability-pillar/sustainability-pillar.html'

type AwsBp = { pillar: string, url: string, title: string, guidance: string }

// Design principles / best-practice areas of each pillar, summarized (not
// verbatim). Each is an original short paraphrase of the published guidance.
const AWS_WELL_ARCHITECTED_BPS: AwsBp[] = [
    // Operational Excellence
    { pillar: 'Operational Excellence', url: AWS_WA_OPS, title: 'Perform operations as code', guidance: 'Define the whole workload — infrastructure and operations procedures — as code and update it with code, so operations are automated, repeatable, and limit human error.' },
    { pillar: 'Operational Excellence', url: AWS_WA_OPS, title: 'Make frequent, small, reversible changes', guidance: 'Design components so they can be updated regularly in small increments that can be rolled back if they fail, reducing the blast radius of any single change.' },
    { pillar: 'Operational Excellence', url: AWS_WA_OPS, title: 'Refine operations procedures frequently', guidance: 'Evolve procedures as you use them and run regular game days to validate that procedures are effective and that teams are familiar with executing them.' },
    { pillar: 'Operational Excellence', url: AWS_WA_OPS, title: 'Anticipate failure', guidance: 'Run pre-mortems to identify potential failure sources, test failure scenarios, and confirm your understanding of their impact before they happen in production.' },
    { pillar: 'Operational Excellence', url: AWS_WA_OPS, title: 'Learn from all operational events', guidance: 'Drive improvement from every operational event and failure, capture the lessons learned, and share them across teams to raise the whole organization\'s bar.' },
    { pillar: 'Operational Excellence', url: AWS_WA_OPS, title: 'Use observability to gain actionable insight', guidance: 'Instrument the workload with telemetry so you understand its internal state and health, and can act on actionable signals rather than raw noise.' },
    // Security
    { pillar: 'Security', url: AWS_WA_SEC, title: 'Implement a strong identity foundation', guidance: 'Apply least privilege, enforce separation of duties with appropriate authorization, centralize identity management, and eliminate reliance on long-term static credentials.' },
    { pillar: 'Security', url: AWS_WA_SEC, title: 'Enable traceability', guidance: 'Monitor, alert on, and audit actions and changes in near real time, integrating logs and metrics so the environment can respond automatically.' },
    { pillar: 'Security', url: AWS_WA_SEC, title: 'Apply security at all layers', guidance: 'Use defense in depth across edge, network, load balancer, compute, operating system, application, and code rather than relying on a single perimeter.' },
    { pillar: 'Security', url: AWS_WA_SEC, title: 'Automate security best practices', guidance: 'Implement controls as versioned code so security scales cost-effectively and consistently — security mechanisms defined and deployed as software.' },
    { pillar: 'Security', url: AWS_WA_SEC, title: 'Protect data in transit and at rest', guidance: 'Classify data by sensitivity and apply encryption, tokenization, and fine-grained access control appropriate to each classification.' },
    { pillar: 'Security', url: AWS_WA_SEC, title: 'Keep people away from data', guidance: 'Reduce or eliminate direct human access and manual processing of data to lower the risk of mishandling, modification, and human error.' },
    { pillar: 'Security', url: AWS_WA_SEC, title: 'Prepare for security events', guidance: 'Have an incident-response process, run simulations, and use tooling with automation to increase the speed of detection, investigation, and recovery.' },
    // Reliability
    { pillar: 'Reliability', url: AWS_WA_REL, title: 'Automatically recover from failure', guidance: 'Monitor workloads for key performance indicators and trigger automation when a threshold is breached to notify, track, and automatically recover from failure.' },
    { pillar: 'Reliability', url: AWS_WA_REL, title: 'Test recovery procedures', guidance: 'Use automation to simulate failures and recreate past incidents so you exercise recovery paths and fix them before a real failure exposes them.' },
    { pillar: 'Reliability', url: AWS_WA_REL, title: 'Scale horizontally to increase availability', guidance: 'Replace one large resource with multiple smaller ones and distribute requests across them so a single failure does not take down the whole workload.' },
    { pillar: 'Reliability', url: AWS_WA_REL, title: 'Stop guessing capacity', guidance: 'Monitor demand and automate adding or removing resources to maintain the level that satisfies demand without over- or under-provisioning.' },
    { pillar: 'Reliability', url: AWS_WA_REL, title: 'Manage change through automation', guidance: 'Make changes to infrastructure using automation so changes are tracked, reviewed, and reversible, and manage the automation itself as a controlled asset.' },
    // Performance Efficiency
    { pillar: 'Performance Efficiency', url: AWS_WA_PERF, title: 'Democratize advanced technologies', guidance: 'Consume complex technologies (e.g. managed databases, ML) as a service so the team focuses on product development instead of provisioning and operating them.' },
    { pillar: 'Performance Efficiency', url: AWS_WA_PERF, title: 'Go global in minutes', guidance: 'Deploy across multiple AWS Regions to give customers lower latency and a better experience at minimal additional cost and effort.' },
    { pillar: 'Performance Efficiency', url: AWS_WA_PERF, title: 'Use serverless architectures', guidance: 'Remove the operational burden of running and maintaining servers for compute so you can lower cost and scale more easily.' },
    { pillar: 'Performance Efficiency', url: AWS_WA_PERF, title: 'Experiment more often', guidance: 'Because virtual resources are quick and automatable, run frequent comparative tests across instance types, storage, and configurations to find the best fit.' },
    { pillar: 'Performance Efficiency', url: AWS_WA_PERF, title: 'Consider mechanical sympathy', guidance: 'Choose the technology approach that aligns best with the workload goal — for example, match the data store to the data access pattern.' },
    // Cost Optimization
    { pillar: 'Cost Optimization', url: AWS_WA_COST, title: 'Implement cloud financial management', guidance: 'Invest in the people, processes, and tooling of cloud financial management (FinOps) so the organization can become and stay cost-efficient.' },
    { pillar: 'Cost Optimization', url: AWS_WA_COST, title: 'Adopt a consumption model', guidance: 'Pay only for the compute you consume and increase or decrease usage with business need rather than forecasting and over-provisioning.' },
    { pillar: 'Cost Optimization', url: AWS_WA_COST, title: 'Measure overall efficiency', guidance: 'Measure the business output of the workload against the cost to deliver it, and use that ratio to inform decisions that raise output or lower cost.' },
    { pillar: 'Cost Optimization', url: AWS_WA_COST, title: 'Stop spending on undifferentiated heavy lifting', guidance: 'Let AWS operate data centers and infrastructure so spend and effort shift from racking and stacking toward customer-facing differentiation.' },
    { pillar: 'Cost Optimization', url: AWS_WA_COST, title: 'Analyze and attribute expenditure', guidance: 'Identify the usage and cost of systems and attribute them to owners, enabling transparent return-on-investment and targeted optimization.' },
    // Sustainability
    { pillar: 'Sustainability', url: AWS_WA_SUS, title: 'Understand your impact', guidance: 'Measure the impact of the cloud workload, model future impact, and include all sources of impact — including the downstream impact of customer use.' },
    { pillar: 'Sustainability', url: AWS_WA_SUS, title: 'Establish sustainability goals', guidance: 'Set long-term sustainability goals for each workload, such as reducing the compute and storage resources required per unit of work.' },
    { pillar: 'Sustainability', url: AWS_WA_SUS, title: 'Maximize utilization', guidance: 'Right-size workloads and use efficient designs to keep utilization high, so the energy efficiency of the underlying hardware is maximized.' },
    { pillar: 'Sustainability', url: AWS_WA_SUS, title: 'Adopt more efficient hardware and software', guidance: 'Design for flexibility so you can anticipate and adopt newer, more efficient hardware and software offerings as they become available.' },
    { pillar: 'Sustainability', url: AWS_WA_SUS, title: 'Use managed services', guidance: 'Prefer managed services shared across a broad customer base to raise aggregate utilization and reduce the total infrastructure your workload requires.' },
    { pillar: 'Sustainability', url: AWS_WA_SUS, title: 'Reduce downstream impact', guidance: 'Reduce the energy and resources customers need to use your services, and reduce the need for them to upgrade devices to keep using them.' },
]

const awsWellArchitected: Source = {
    defaultBrain: {
        externalId: 'aws-well-architected',
        name: 'AWS Architect Brain',
        domain: 'cloud',
    },
    provenance: {
        source: 'AWS Well-Architected Framework',
        license: 'Cite AWS; summarized reference (not verbatim docs)',
        url: AWS_WA_LANDING,
    },
    disclaimer: 'Summarized reference to AWS Well-Architected guidance; verify against current AWS docs.',
    // Curated in-code dataset (no fetch). `limit`/`offset` window the list;
    // `years` doesn't apply.
    async *fetchItems({ limit, offset, log }) {
        const bps = AWS_WELL_ARCHITECTED_BPS.slice(offset, offset + limit)
        log(`aws-well-architected: ${AWS_WELL_ARCHITECTED_BPS.length} curated best practices (summarized); emitting ${bps.length} from offset ${offset}`)
        for (const bp of bps) {
            yield {
                type: 'fact',
                // ADMIN_CREATED lands CONFIRMED (confidence 1.0) — surfaces in
                // brain search immediately, no review step.
                source: 'admin_created',
                scope: 'project',
                importance: 6,
                category: 'aws-well-architected',
                content: `AWS Well-Architected — ${bp.pillar}: ${bp.title}\n${bp.guidance}`,
                metadata: {
                    // One subject per best practice → coverage counts practices.
                    subject: { kind: 'aws-wa-practice', externalId: `aws-wa-${slug(bp.pillar)}-${slug(bp.title)}` },
                    pillar: bp.pillar,
                    practice: bp.title,
                    sourceUrl: bp.url,
                    source: 'AWS Well-Architected Framework',
                    license: 'summarized-cite-aws',
                    summarized: true, // paraphrased, not verbatim AWS docs
                },
            }
        }
    },
}

// ─── ICD-10-CM diagnosis codes (CMS) ─────────────────────────────────────
// Healthcare/medical-coding domain. CMS publishes the annual ICD-10-CM code set
// as a U.S. Government work (public domain), the same clean-license footing as
// SEC/openFDA. We download the "code descriptions in tabular order" ZIP from
// cms.gov, inflate the fixed-width order file, and turn each code into one
// `<code> — <description>` fact with its chapter and billable flag. ICD ONLY —
// we deliberately exclude AMA-licensed CPT. The flat CMS order file carries code
// + description but not the tabular includes/excludes notes (those live in the
// separate XML tabular list), so notes are omitted here and marked as such.

const ICD10CM_URL = process.env.ICD10CM_URL
    ?? 'https://www.cms.gov/files/zip/2025-code-descriptions-tabular-order.zip'
const ICD_UA = process.env.ICD10CM_USER_AGENT ?? 'ThinkFleet MemMesh brain-seeder (admin@thinkfleet.ai)'
const ICD_MAX_CONTENT = 1200

/**
 * Extract the first member of a standard (multi-file) ZIP whose name matches
 * `match`, inflating its deflate stream. Unlike fetchTitle26Xml (a single
 * streaming member with zero-size headers), CMS archives store real compressed
 * sizes, so we walk local file headers by their declared sizes.
 */
function unzipMember(zip: Buffer, match: RegExp): { name: string, data: Buffer } | null {
    let o = 0
    while (o + 30 <= zip.length && zip.readUInt32LE(o) === 0x04034B50) {
        const method = zip.readUInt16LE(o + 8)
        const compSize = zip.readUInt32LE(o + 18)
        const nameLen = zip.readUInt16LE(o + 26)
        const extraLen = zip.readUInt16LE(o + 28)
        const name = zip.subarray(o + 30, o + 30 + nameLen).toString('latin1')
        const dataStart = o + 30 + nameLen + extraLen
        if (compSize === 0) break // streaming data descriptor (no size) — unsupported here
        if (match.test(name)) {
            const raw = method === 0
                ? zip.subarray(dataStart, dataStart + compSize)
                : inflateRawSync(zip.subarray(dataStart, dataStart + compSize))
            return { name, data: raw }
        }
        o = dataStart + compSize
    }
    return null
}

/** Insert the ICD-10-CM decimal point (after the 3-char category): A000 → A00.0. */
function formatIcdCode(code: string): string {
    return code.length > 3 ? `${code.slice(0, 3)}.${code.slice(3)}` : code
}

/** ICD-10-CM chapter for a code, from its letter + first two digits. */
function icdChapter(code: string): string {
    const L = (code[0] ?? '').toUpperCase()
    const n = parseInt(code.slice(1, 3), 10)
    const N = Number.isNaN(n) ? 0 : n
    switch (L) {
        case 'A': case 'B': return 'Certain infectious and parasitic diseases (A00-B99)'
        case 'C': return 'Neoplasms (C00-D49)'
        case 'D': return N <= 49 ? 'Neoplasms (C00-D49)' : 'Diseases of the blood and blood-forming organs and certain disorders involving the immune mechanism (D50-D89)'
        case 'E': return 'Endocrine, nutritional and metabolic diseases (E00-E89)'
        case 'F': return 'Mental, behavioral and neurodevelopmental disorders (F01-F99)'
        case 'G': return 'Diseases of the nervous system (G00-G99)'
        case 'H': return N <= 59 ? 'Diseases of the eye and adnexa (H00-H59)' : 'Diseases of the ear and mastoid process (H60-H95)'
        case 'I': return 'Diseases of the circulatory system (I00-I99)'
        case 'J': return 'Diseases of the respiratory system (J00-J99)'
        case 'K': return 'Diseases of the digestive system (K00-K95)'
        case 'L': return 'Diseases of the skin and subcutaneous tissue (L00-L99)'
        case 'M': return 'Diseases of the musculoskeletal system and connective tissue (M00-M99)'
        case 'N': return 'Diseases of the genitourinary system (N00-N99)'
        case 'O': return 'Pregnancy, childbirth and the puerperium (O00-O9A)'
        case 'P': return 'Certain conditions originating in the perinatal period (P00-P96)'
        case 'Q': return 'Congenital malformations, deformations and chromosomal abnormalities (Q00-Q99)'
        case 'R': return 'Symptoms, signs and abnormal clinical and laboratory findings, not elsewhere classified (R00-R99)'
        case 'S': case 'T': return 'Injury, poisoning and certain other consequences of external causes (S00-T88)'
        case 'V': case 'W': case 'X': case 'Y': return 'External causes of morbidity (V00-Y99)'
        case 'Z': return 'Factors influencing health status and contact with health services (Z00-Z99)'
        case 'U': return 'Codes for special purposes (U00-U85)'
        default: return 'Uncategorized'
    }
}

const icd10cm: Source = {
    defaultBrain: {
        externalId: 'icd10cm',
        name: 'Medical Coding Brain (ICD-10-CM)',
        domain: 'healthcare',
    },
    provenance: {
        source: 'ICD-10-CM (CMS)',
        license: 'Public domain (U.S. Government work)',
        url: 'https://www.cms.gov/medicare/coding-billing/icd-10-codes',
    },
    disclaimer: 'ICD-10-CM reference (CMS). NOT medical advice; excludes AMA-licensed CPT.',
    // `limit` = number of codes to cover; `offset` chunks the ~97k-code set into
    // resumable runs. `years` doesn't apply (no time series).
    async *fetchItems({ limit, offset, log }) {
        log(`icd10cm: downloading CMS ICD-10-CM code set — ${ICD10CM_URL}`)
        const res = await fetch(ICD10CM_URL, { headers: { 'User-Agent': ICD_UA } })
        if (!res.ok) throw new Error(`CMS ICD-10-CM ${res.status}: ${(await res.text()).slice(0, 200)}`)
        const zip = Buffer.from(await res.arrayBuffer())
        if (zip.readUInt32LE(0) !== 0x04034B50) throw new Error('icd10cm: not a zip (bad local-header signature)')
        // Prefer the order file (all codes incl. non-billable headers + billable
        // flag); fall back to the codes file (billable leaves only).
        const member = unzipMember(zip, /icd10cm_order_\d+\.txt$/i) ?? unzipMember(zip, /icd10cm_codes_\d+\.txt$/i)
        if (!member) throw new Error('icd10cm: no order/codes .txt member found in the archive')
        const isOrder = /order/i.test(member.name)
        const lines = member.data.toString('utf8').split(/\r?\n/).filter((l) => l.length > 0)
        log(`icd10cm: parsed ${lines.length} rows from ${member.name}; emitting up to ${limit} from offset ${offset}`)

        let emitted = 0
        let skipped = 0
        for (let i = offset; i < lines.length && emitted < limit; i++) {
            try {
                const line = lines[i]
                let code: string
                let billable: boolean
                let desc: string
                if (isOrder) {
                    // Fixed-width order file: order(0-4) code(6-12) flag(14) short(16-75) long(77+).
                    code = line.slice(6, 13).trim()
                    billable = line.slice(14, 15) === '1'
                    desc = line.slice(77).trim() || line.slice(16, 76).trim()
                }
                else {
                    // Codes file: "<code><spaces><description>" (billable leaves only).
                    const m = line.match(/^(\S+)\s+(.+)$/)
                    if (!m) { skipped++; continue }
                    code = m[1]
                    billable = true
                    desc = m[2].trim()
                }
                if (!code || !desc) { skipped++; continue }
                const formatted = formatIcdCode(code)
                let content = `${formatted} — ${desc}`
                if (content.length > ICD_MAX_CONTENT) content = `${content.slice(0, ICD_MAX_CONTENT).trimEnd()}…`
                emitted++
                yield {
                    type: 'fact',
                    // ADMIN_CREATED lands CONFIRMED (confidence 1.0) — surfaces in
                    // brain search immediately, no review step.
                    source: 'admin_created',
                    scope: 'project',
                    importance: billable ? 6 : 4, // non-billable category headers rank lower
                    category: 'icd10cm',
                    content,
                    metadata: {
                        // One subject per code → coverage counts distinct codes.
                        subject: { kind: 'icd10cm-code', externalId: `icd10cm-${slug(formatted)}` },
                        code: formatted,
                        rawCode: code,
                        billable,
                        chapter: icdChapter(code),
                        source: 'ICD-10-CM (CMS)',
                        license: 'public-domain',
                        sourceUrl: 'https://www.cms.gov/medicare/coding-billing/icd-10-codes',
                        downloadUrl: ICD10CM_URL,
                    },
                }
            }
            catch (err) {
                // Fail-soft: one malformed row never aborts a long run.
                skipped++
                log(`icd10cm: skipped a row (${err instanceof Error ? err.message : String(err)})`)
            }
        }
        log(`icd10cm: emitted ${emitted} code facts (${skipped} skipped/empty)`)
    },
}

const SOURCES: Record<string, Source> = {
    'openfda-drug-labels': openFdaDrugLabels,
    'sec-edgar-facts': secEdgarFacts,
    'us-tax-code': usTaxCode,
    'kubernetes-docs': kubernetesDocs,
    'edgar-contracts': edgarContracts,
    'aws-well-architected': awsWellArchitected,
    'icd10cm': icd10cm,
    // Next adapters drop in here: 'pubmed-abstracts', 'caselaw', …
}

// ─── Runner ──────────────────────────────────────────────────────────────

/** The offset to start a resumable run from: the later of --offset and the
 * value saved in the checkpoint file (if any). No checkpoint → just --offset. */
function readCheckpointOffset(args: Args): number {
    if (!args.checkpoint) return args.offset
    try {
        const saved = Number(fs.readFileSync(args.checkpoint, 'utf8').trim())
        if (Number.isFinite(saved)) return Math.max(args.offset, saved)
    }
    catch { /* no checkpoint yet — first run */ }
    return args.offset
}

/** Record the next offset to resume from (all records below it are ingested). */
function writeCheckpoint(file: string, offset: number): void {
    fs.writeFileSync(file, String(offset))
}

async function main(): Promise<void> {
    const args = parseArgs()
    const source = SOURCES[args.source]
    if (!source) {
        fail(`unknown --source "${args.source}". Known: ${Object.keys(SOURCES).join(', ')}`)
    }

    const externalId = args.brainExternalId ?? source.defaultBrain.externalId
    const name = args.brainName ?? source.defaultBrain.name
    const domain = args.domain ?? source.defaultBrain.domain

    log(`source:     ${args.source}`)
    log(`brain:      ${externalId} ("${name}") domain=${domain} v${args.version}`)
    log(`provenance: ${source.provenance.source} [${source.provenance.license}]`)
    if (source.disclaimer) log(`note:       ${source.disclaimer}`)
    log(`target:     ${args.baseUrl}/v1/projects/${args.projectId}`)
    const graphMode: GraphMode = source.graphMode ?? 'off'
    log(`graphMode:  ${graphMode}${graphMode === 'llm' ? '' : ' (per-item LLM extraction OFF during ingest)'}`)
    log(args.dryRun ? 'MODE:       DRY RUN (no writes)\n' : '')

    // GUARDRAIL (P0, issue #210): a bulk seed must never fire the per-item
    // claude-haiku graph extractor — that was the cost bleed. Unless the source
    // explicitly opts into graphMode 'llm', disable extraction for this project
    // before ingesting. Structured sources get their graph from the P1 structural
    // builder instead. Fail LOUD but don't abort: a stale API (no toggle route)
    // shouldn't block a seed, but the operator must see the warning.
    if (!args.dryRun && graphMode !== 'llm') {
        try {
            await apiCall(args, 'POST', `/v1/projects/${args.projectId}/admin/memory/graph/extraction/toggle`, { enabled: false })
            log('extraction: disabled for this project (no claude-haiku on bulk ingest)')
        }
        catch (err) {
            log(`WARNING: could not disable per-project extraction (${(err as Error).message}). `
                + 'If AP_MEMORY_ENTITY_EXTRACTION_ENABLED is true, this ingest may trigger per-item LLM calls.')
        }
    }

    // 1+2. FETCH + INGEST, streaming batches so memory stays flat regardless of
    //      corpus size. Track subjects for coverage.
    const subjects = new Set<string>()
    let batch: SeedItem[] = []
    let saved = 0
    let failed = 0
    let sampled = false

    // Create/get the brain BEFORE ingest so every item can be tagged with its
    // brainId — this is what divides a brain's content from the project's other
    // (working) memory. Coverage on the card is zero for now; it's patched with
    // the real counts after ingest completes.
    let brainId: string | null = null
    if (!args.dryRun) {
        const prelimCard = {
            provenance: [source.provenance],
            coverage: { subjects: 0, facts: 0, reasoning: { procedures: 0, checklists: 0, decompositions: 0, total: 0 }, freshness: 'T-0' },
            predictEnabled: false,
        }
        brainId = await ensureBrain(args, { externalId, name, domain, card: prelimCard })
        log(`brain ready: ${brainId} (tagging ingested memory with this brainId)`)
    }

    const flush = async (): Promise<void> => {
        if (batch.length === 0) return
        // Tag every item with the brain it belongs to.
        if (brainId) for (const it of batch) it.brainId = brainId
        if (args.dryRun) {
            if (!sampled) { log(`sample item:\n${JSON.stringify(batch[0], null, 2)}\n`); sampled = true }
            saved += batch.length
            batch = []
            return
        }
        // Async: apply backpressure so a big corpus can't outrun the workers
        // and pile unboundedly in Redis.
        if (args.async) await awaitQueueCapacity(args, log)
        // Strip the internal _offset before sending to /memory/bulk.
        const report = await bulkIngest(args, batch.map(({ _offset: _o, ...rest }) => rest))
        saved += report.saved
        failed += report.failed
        if (report.failed > 0) log(`  batch: ${report.failed} failed (e.g. ${report.errors[0]?.message ?? '?'})`)
        log(`  ingested ${saved} items (${subjects.size} subjects)…`)
        batch = []
    }

    // Resumable runs: start at the checkpoint (or --offset, whichever is later).
    const startOffset = readCheckpointOffset(args)
    if (args.checkpoint) log(`checkpoint:  ${args.checkpoint} → resuming at offset ${startOffset}`)

    // curOffset tracks the source record (company) currently being yielded. In
    // checkpoint mode we flush only at record boundaries so a record is never
    // split across a flush — a crash then resumes cleanly with no duplicates.
    let curOffset = -1
    for await (const item of source.fetchItems({ limit: args.limit, offset: startOffset, years: args.years, log })) {
        const subj = (item.metadata?.subject as { externalId?: string } | undefined)?.externalId
        if (subj) subjects.add(subj)
        const off = item._offset
        if (args.checkpoint && off !== undefined && off !== curOffset) {
            // A new record started; the batch now holds complete records through
            // curOffset. Flush + checkpoint at the batch-size threshold.
            if (batch.length >= args.batchSize) {
                await flush()
                if (curOffset >= 0 && !args.dryRun) writeCheckpoint(args.checkpoint, curOffset + 1)
            }
            curOffset = off
        }
        batch.push(item)
        if (!args.checkpoint && batch.length >= args.batchSize) await flush()
    }
    await flush()
    // Final: everything through the last record is flushed.
    if (args.checkpoint && !args.dryRun && curOffset >= 0) writeCheckpoint(args.checkpoint, curOffset + 1)

    log(`\nINGEST ${args.async ? 'ENQUEUED' : 'DONE'}: ${saved} items ${args.async ? 'enqueued' : 'saved'}, ${failed} failed, ${subjects.size} subjects.`)
    if (saved === 0) fail('no items produced — refusing to publish an empty brain.')

    // Async mode: wait for the worker pool to drain the queue so the brain is
    // fully written before we publish it. Observational — the writes proceed
    // regardless — but it gives an honest "done" and accurate publish timing.
    if (args.async && !args.dryRun) {
        log('waiting for the ingest queue to drain (workers are writing)…')
        await waitForDrain(args, log)
    }

    // 3. CARD — provenance/license (publish gate) + computed coverage.
    // reasoning starts at zero: seeding only ingests facts. induce-brain-
    // reasoning.ts re-patches this with the real procedure/checklist/
    // decomposition counts, so a facts-only brain honestly advertises "no
    // reasoning layer" and an induced one advertises the moat.
    const card = {
        provenance: [source.provenance],
        coverage: {
            subjects: subjects.size,
            facts: saved,
            reasoning: { procedures: 0, checklists: 0, decompositions: 0, total: 0 },
            freshness: 'T-0',
        },
        predictEnabled: false, // a static public knowledge brain is retrieval, not behavior
    }
    if (args.dryRun) {
        log(`would create/patch brain with card:\n${JSON.stringify(card, null, 2)}`)
        log(`would set visibility=${args.visibility}${args.publish ? ', status=PUBLISHED' : ''}`)
        log('\nDRY RUN complete.')
        return
    }

    // The brain was created before ingest; patch the card with the real coverage.
    if (!brainId) fail('brain was not created before ingest — cannot patch card.')
    await patchBrain(args, brainId, { card })
    log(`brain card updated: ${brainId}`)

    // 4. PUBLISH.
    if (args.publish) {
        await patchBrain(args, brainId, { status: 'PUBLISHED' })
        log(`PUBLISHED ${externalId} → visible in the catalog, consumable over MCP.`)
        log(`verify:  GET ${args.baseUrl}/v1/brains/public-catalog?search=${externalId}`)
    }
    else {
        log(`left as DRAFT/${args.visibility}. Re-run with --publish to list it.`)
    }
}

// ─── API calls ───────────────────────────────────────────────────────────

type BulkReport = { requested: number, saved: number, failed: number, errors: Array<{ index: number, message: string }> }

async function bulkIngest(args: Args, items: SeedItem[]): Promise<BulkReport> {
    if (args.async) {
        // Durable enqueue: the API accepts instantly and a bounded worker pool
        // does the actual writes. "saved" here means "accepted into the queue";
        // the write itself is confirmed asynchronously (and retried on failure).
        const { enqueued } = await apiCall<{ enqueued: number }>(
            args, 'POST', `/v1/projects/${args.projectId}/memory/bulk/enqueue`, { items },
        )
        return { requested: items.length, saved: enqueued, failed: items.length - enqueued, errors: [] }
    }
    return apiCall<BulkReport>(args, 'POST', `/v1/projects/${args.projectId}/memory/bulk`, { items })
}

type IngestQueueStats = { waiting: number, active: number, completed: number, failed: number, delayed: number }

/** Backpressure: before enqueuing more, if the queue is already deep, wait for
 * the workers to drain it below a low-water mark. Bounds Redis memory so a huge
 * corpus can't outrun the drain and pile unboundedly. Best-effort — if stats
 * are unavailable it does not block (falls back to unthrottled enqueue). Tune
 * with SEED_BRAIN_QUEUE_HIGH / _LOW. */
async function awaitQueueCapacity(args: Args, log: (m: string) => void): Promise<void> {
    const HIGH = Number(process.env.SEED_BRAIN_QUEUE_HIGH ?? 20_000)
    const LOW = Number(process.env.SEED_BRAIN_QUEUE_LOW ?? 10_000)
    const path = `/v1/projects/${args.projectId}/memory/ingest-queue/stats`
    let waited = false
    for (;;) {
        let s: IngestQueueStats
        try { s = await apiCall<IngestQueueStats>(args, 'GET', path) }
        catch { return } // stats unavailable → don't throttle
        const pending = s.waiting + s.active + s.delayed
        if (pending < (waited ? LOW : HIGH)) {
            if (waited) log(`  backpressure: drained to ${pending} — resuming enqueue`)
            return
        }
        if (!waited) log(`  backpressure: queue at ${pending} (>${HIGH}) — pausing enqueue until it drains to ${LOW}`)
        waited = true
        await new Promise((r) => setTimeout(r, 5_000))
    }
}

/** After async enqueue, poll the ingest queue until the workers have drained it
 * (nothing waiting/active/delayed). Purely observational — the writes happen
 * whether or not the seeder waits, but this gives a clear "done" signal. */
async function waitForDrain(args: Args, log: (m: string) => void): Promise<void> {
    const path = `/v1/projects/${args.projectId}/memory/ingest-queue/stats`
    let lastLog = 0
    for (;;) {
        let s: IngestQueueStats
        try { s = await apiCall<IngestQueueStats>(args, 'GET', path) }
        catch (err) { log(`  drain: stats unavailable (${err instanceof Error ? err.message : err}) — stopping wait`); return }
        const pending = s.waiting + s.active + s.delayed
        const now = Date.now()
        if (now - lastLog > 10_000 || pending === 0) {
            log(`  drain: waiting=${s.waiting} active=${s.active} delayed=${s.delayed} completed=${s.completed} failed=${s.failed}`)
            lastLog = now
        }
        if (pending === 0) { log('  drain: queue empty — all enqueued items processed.'); return }
        await new Promise((r) => setTimeout(r, 5_000))
    }
}

async function ensureBrain(
    args: Args,
    spec: { externalId: string, name: string, domain: string, card: unknown },
): Promise<string> {
    // Create; if the slug already exists, find it and patch instead — makes the
    // whole script idempotent.
    try {
        const created = await apiCall<{ id: string }>(args, 'POST', `/v1/projects/${args.projectId}/brains`, {
            externalId: spec.externalId,
            name: spec.name,
            domain: spec.domain,
            version: args.version,
            visibility: args.visibility,
            card: spec.card,
        })
        return created.id
    }
    catch (err) {
        if (!(err instanceof ApiError) || err.status !== 409 && !/already exists/i.test(err.body)) throw err
        log('brain slug exists — updating in place.')
        const list = await apiCall<{ data: Array<{ id: string, externalId: string }> }>(
            args, 'GET', `/v1/projects/${args.projectId}/brains?limit=100`,
        )
        const found = list.data.find((b) => b.externalId === spec.externalId)
        if (!found) throw new Error(`brain "${spec.externalId}" reported as existing but not found in list`)
        await patchBrain(args, found.id, {
            name: spec.name, domain: spec.domain, version: args.version,
            visibility: args.visibility, card: spec.card,
        })
        return found.id
    }
}

async function patchBrain(args: Args, brainId: string, body: Record<string, unknown>): Promise<void> {
    await apiCall(args, 'PATCH', `/v1/projects/${args.projectId}/brains/${brainId}`, body)
}

class ApiError extends Error {
    constructor(readonly status: number, readonly body: string, msg: string) { super(msg) }
}

/** Exponential backoff with jitter, capped at 30s. */
function backoff(attempt: number): Promise<void> {
    const ms = Math.min(30_000, 500 * 2 ** attempt) + Math.floor(Math.random() * 500)
    return new Promise((r) => setTimeout(r, ms))
}

async function apiCall<T = unknown>(args: Args, method: string, path: string, body?: unknown, attempt = 0): Promise<T> {
    // Retry transient failures so a long run survives network drops (wifi
    // transitions), rate limits, and brief 5xx blips instead of crashing.
    const MAX_ATTEMPTS = 10
    // Per-request timeout so a HUNG connection (e.g. an ALB cutting an idle
    // socket without sending a FIN — undici then waits forever) aborts and
    // falls into the retry path below instead of stalling the whole run.
    const REQUEST_TIMEOUT_MS = Number(process.env.SEED_BRAIN_REQUEST_TIMEOUT_MS ?? 120_000)
    try {
        const res = await fetch(`${args.baseUrl}${path}`, {
            method,
            headers: { 'Authorization': `Bearer ${args.token}`, 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
        const text = await res.text()
        if (!res.ok) {
            if ((res.status === 429 || res.status >= 500) && attempt < MAX_ATTEMPTS) {
                await backoff(attempt)
                return apiCall(args, method, path, body, attempt + 1)
            }
            throw new ApiError(res.status, text, `${method} ${path} → ${res.status}: ${text.slice(0, 400)}`)
        }
        return (text ? JSON.parse(text) : {}) as T
    }
    catch (err) {
        // Network-level failure (fetch failed, ECONNRESET, timeout) — retry.
        if (!(err instanceof ApiError) && attempt < MAX_ATTEMPTS) {
            await backoff(attempt)
            return apiCall(args, method, path, body, attempt + 1)
        }
        throw err
    }
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function parseArgs(): Args {
    const map = new Map<string, string>()
    for (const arg of process.argv.slice(2)) {
        const m = arg.match(/^--([^=]+)=(.*)$/) ?? arg.match(/^--([^=]+)$/)
        if (m) map.set(m[1], m[2] ?? 'true')
    }
    const baseUrl = (map.get('base-url') ?? process.env.SEED_BRAIN_BASE_URL ?? '').replace(/\/$/, '')
    const projectId = map.get('project-id') ?? process.env.SEED_BRAIN_PROJECT_ID ?? ''
    const token = map.get('token') ?? process.env.SEED_BRAIN_TOKEN ?? ''
    if (!baseUrl || !projectId || !token) {
        fail('required: --base-url, --project-id, --token (or SEED_BRAIN_BASE_URL / _PROJECT_ID / _TOKEN)')
    }
    const visibility = (map.get('visibility') ?? 'PUBLIC').toUpperCase()
    if (!['PUBLIC', 'UNLISTED', 'PRIVATE'].includes(visibility)) fail(`bad --visibility "${visibility}"`)
    return {
        baseUrl,
        projectId,
        token,
        source: map.get('source') ?? 'openfda-drug-labels',
        limit: Number(map.get('limit') ?? 500),
        offset: Number(map.get('offset') ?? 0),
        brainExternalId: map.get('brain-external-id'),
        brainName: map.get('brain-name'),
        domain: map.get('domain'),
        version: map.get('version') ?? '1.0.0',
        visibility: visibility as Args['visibility'],
        publish: map.has('publish'),
        dryRun: map.has('dry-run'),
        async: map.has('async'),
        batchSize: Number(map.get('batch-size') ?? 200),
        checkpoint: map.get('checkpoint'),
        years: Math.max(1, Number(map.get('years') ?? 5)),
    }
}

/** openFDA effective_time is YYYYMMDD; turn it into an ISO date for validFrom. */
function parseEffectiveTime(t?: string): string | undefined {
    if (!t || !/^\d{8}$/.test(t)) return undefined
    return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T00:00:00.000Z`
}

function slug(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)
}

function sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms))
}

function log(m: string): void {
    // eslint-disable-next-line no-console
    console.log(m)
}

function fail(m: string): never {
    // eslint-disable-next-line no-console
    console.error(`seed-brain: ${m}`)
    process.exit(1)
}

main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err instanceof Error ? err.stack ?? err.message : err)
    process.exit(1)
})
