/**
 * Memory engine — load test + prediction validation.
 *
 * Seeds synthetic data with KNOWN ground truth, then asserts the engine's
 * predictions match it, and finally hammers the predict endpoint to measure
 * latency/throughput. Targets the HTTP API (works against QA or local).
 *
 * What it validates (clean ground truth via the typed-observation store):
 *   - numeric  → predicted next value ≈ the injected mean, interval brackets it
 *   - anomaly  → a 10× spike is flagged; an in-range value is not
 *   - abstention → too-few observations returns abstained=true (not a guess)
 *
 * event_occurrence / event_time are EXERCISED in the load phase but their
 * correctness is not asserted here — they read backdated *activity items*
 * (type=event with metadata.subject + historical valid_from), which need an
 * activity-ingest route. Wire that and extend `validateEventKinds()`.
 *
 * Usage:
 *   MEMORY_API_BASE_URL=http://localhost:3000 \
 *   MEMORY_API_KEY=sk-... \
 *   MEMORY_PROJECT_ID=<projectId> \
 *   npx tsx scripts/memory-loadtest.ts
 *
 * Optional env: LOAD_TOTAL (default 500), LOAD_CONCURRENCY (default 20),
 *               NUMERIC_SUBJECTS (default 25), ANOMALY_SUBJECTS (default 25).
 */

type Json = Record<string, unknown>

interface Config {
    baseUrl: string
    apiKey: string
    projectId: string
    loadTotal: number
    loadConcurrency: number
    numericSubjects: number
    anomalySubjects: number
}

function loadConfig(): Config {
    const baseUrl = process.env.MEMORY_API_BASE_URL
    const apiKey = process.env.MEMORY_API_KEY
    const projectId = process.env.MEMORY_PROJECT_ID
    if (!baseUrl || !apiKey || !projectId) {
        console.error(
            'Missing required env: MEMORY_API_BASE_URL, MEMORY_API_KEY, MEMORY_PROJECT_ID',
        )
        process.exit(2)
    }
    return {
        baseUrl: baseUrl.replace(/\/$/, ''),
        apiKey,
        projectId,
        loadTotal: Number(process.env.LOAD_TOTAL ?? 500),
        loadConcurrency: Number(process.env.LOAD_CONCURRENCY ?? 20),
        numericSubjects: Number(process.env.NUMERIC_SUBJECTS ?? 25),
        anomalySubjects: Number(process.env.ANOMALY_SUBJECTS ?? 25),
    }
}

async function api(cfg: Config, method: string, path: string, body?: unknown): Promise<{ status: number; json: Json }> {
    const res = await fetch(`${cfg.baseUrl}/v1/projects/${cfg.projectId}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
    })
    let json: Json = {}
    try {
        json = (await res.json()) as Json
    } catch {
        /* empty / non-json body */
    }
    return { status: res.status, json }
}

// ─── helpers ────────────────────────────────────────────────────────

const ATTR = 'order_total'
const KIND = 'merchant'

function gaussian(mean: number, sd: number): number {
    // Box-Muller
    const u = 1 - Math.random()
    const v = Math.random()
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function daysAgoIso(days: number): string {
    return new Date(Date.now() - days * 86_400_000).toISOString()
}

async function ingestObservations(
    cfg: Config,
    rows: Array<{ subjectExternalId: string; valueNumeric: number; observedAt: string }>,
): Promise<void> {
    // Chunk to stay well under the 10k synchronous cap.
    for (let i = 0; i < rows.length; i += 2000) {
        const chunk = rows.slice(i, i + 2000).map((r) => ({
            attributeKey: ATTR,
            subjectKind: KIND,
            subjectExternalId: r.subjectExternalId,
            valueNumeric: r.valueNumeric,
            observedAt: r.observedAt,
        }))
        const { status, json } = await api(cfg, 'POST', '/memory-typed/observations', { observations: chunk })
        if (status !== 200) {
            throw new Error(`ingest failed: ${status} ${JSON.stringify(json)}`)
        }
    }
}

function predictTarget(cfg: Config, subjectExternalId: string, kind: string, extra: Json = {}) {
    return api(cfg, 'POST', '/memory-intelligence/predict', {
        subject: { kind: KIND, externalId: subjectExternalId },
        target: { kind, attributeKey: ATTR, lookbackDays: 365, ...extra },
    })
}

// ─── validation ─────────────────────────────────────────────────────

interface Check {
    name: string
    pass: boolean
    detail: string
}

async function seedAndValidate(cfg: Config): Promise<Check[]> {
    const checks: Check[] = []

    // ── numeric: inject N points ~ N(mean, sd); predicted value ≈ mean ──
    const numericTruth: Array<{ id: string; mean: number; sd: number }> = []
    const numericRows: Array<{ subjectExternalId: string; valueNumeric: number; observedAt: string }> = []
    for (let i = 0; i < cfg.numericSubjects; i++) {
        const id = `num_${i}`
        const mean = 50 + Math.random() * 450 // 50..500
        const sd = mean * 0.08
        numericTruth.push({ id, mean, sd })
        const n = 24
        for (let k = 0; k < n; k++) {
            numericRows.push({
                subjectExternalId: id,
                valueNumeric: Math.max(0, gaussian(mean, sd)),
                observedAt: daysAgoIso(1 + Math.floor((k / n) * 300)),
            })
        }
    }

    // ── anomaly: stable baseline + a final 10× spike (flagged) and a
    //    matched control with an in-range latest value (not flagged) ──
    const anomalyRows: Array<{ subjectExternalId: string; valueNumeric: number; observedAt: string }> = []
    const anomalyTruth: Array<{ id: string; expectAnomaly: boolean }> = []
    for (let i = 0; i < cfg.anomalySubjects; i++) {
        const base = 80 + Math.random() * 40
        const spikeId = `anom_${i}`
        const ctrlId = `ctrl_${i}`
        anomalyTruth.push({ id: spikeId, expectAnomaly: true })
        anomalyTruth.push({ id: ctrlId, expectAnomaly: false })
        for (let k = 0; k < 8; k++) {
            const at = daysAgoIso(10 + k)
            anomalyRows.push({ subjectExternalId: spikeId, valueNumeric: gaussian(base, base * 0.02), observedAt: at })
            anomalyRows.push({ subjectExternalId: ctrlId, valueNumeric: gaussian(base, base * 0.02), observedAt: at })
        }
        // latest values
        anomalyRows.push({ subjectExternalId: spikeId, valueNumeric: base * 10, observedAt: daysAgoIso(1) })
        anomalyRows.push({ subjectExternalId: ctrlId, valueNumeric: base * 1.02, observedAt: daysAgoIso(1) })
    }

    // ── abstention: too few points to estimate ──
    const abstainRows = [
        { subjectExternalId: 'abstain_0', valueNumeric: 100, observedAt: daysAgoIso(5) },
        { subjectExternalId: 'abstain_0', valueNumeric: 110, observedAt: daysAgoIso(3) },
    ]

    console.log(
        `Seeding ${numericRows.length + anomalyRows.length + abstainRows.length} observations …`,
    )
    await ingestObservations(cfg, [...numericRows, ...anomalyRows, ...abstainRows])

    // numeric correctness
    let numPass = 0
    for (const t of numericTruth) {
        const { json } = await predictTarget(cfg, t.id, 'numeric')
        const tp = (json.targetPrediction ?? {}) as Json
        const value = Number(tp.value)
        const lo = Number(tp.valueLower)
        const hi = Number(tp.valueUpper)
        const abstained = Boolean((json.abstained as boolean) ?? tp.abstained)
        const tol = Math.max(t.mean * 0.15, 2 * t.sd)
        const ok = !abstained && Math.abs(value - t.mean) <= tol && lo <= value && value <= hi
        if (ok) numPass++
    }
    checks.push({
        name: 'numeric: predicted value ≈ injected mean (interval brackets)',
        pass: numPass === numericTruth.length,
        detail: `${numPass}/${numericTruth.length} subjects within tolerance`,
    })

    // anomaly correctness
    let anomPass = 0
    for (const t of anomalyTruth) {
        const { json } = await predictTarget(cfg, t.id, 'anomaly')
        const tp = (json.targetPrediction ?? {}) as Json
        const isAnomaly = Boolean(tp.isAnomaly)
        if (isAnomaly === t.expectAnomaly) anomPass++
    }
    checks.push({
        name: 'anomaly: 10× spike flagged, in-range value not flagged',
        pass: anomPass === anomalyTruth.length,
        detail: `${anomPass}/${anomalyTruth.length} subjects classified correctly`,
    })

    // abstention
    const { json: abstainJson } = await predictTarget(cfg, 'abstain_0', 'numeric')
    const abstained = Boolean(
        (abstainJson.abstained as boolean) ?? ((abstainJson.targetPrediction as Json)?.abstained),
    )
    checks.push({
        name: 'abstention: too-few observations → abstained=true (no guess)',
        pass: abstained,
        detail: abstained ? 'abstained as expected' : 'did NOT abstain — should have',
    })

    return checks
}

// ─── load test ──────────────────────────────────────────────────────

async function loadTest(cfg: Config): Promise<void> {
    const subjects = [
        ...Array.from({ length: cfg.numericSubjects }, (_, i) => ({ id: `num_${i}`, kind: 'numeric' })),
        ...Array.from({ length: cfg.anomalySubjects }, (_, i) => ({ id: `anom_${i}`, kind: 'anomaly' })),
    ]
    const latencies: number[] = []
    let errors = 0
    let done = 0
    const start = Date.now()

    async function worker() {
        while (done < cfg.loadTotal) {
            const i = done++
            if (i >= cfg.loadTotal) break
            const s = subjects[i % subjects.length]
            const t0 = Date.now()
            try {
                const { status } = await predictTarget(cfg, s.id, s.kind)
                if (status !== 200) errors++
            } catch {
                errors++
            }
            latencies.push(Date.now() - t0)
        }
    }

    console.log(`\nLoad: ${cfg.loadTotal} predict requests @ concurrency ${cfg.loadConcurrency} …`)
    await Promise.all(Array.from({ length: cfg.loadConcurrency }, () => worker()))
    const elapsed = (Date.now() - start) / 1000

    latencies.sort((a, b) => a - b)
    const pct = (p: number) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))]
    console.log(`  requests:    ${latencies.length}`)
    console.log(`  errors:      ${errors} (${((errors / latencies.length) * 100).toFixed(2)}%)`)
    console.log(`  throughput:  ${(latencies.length / elapsed).toFixed(1)} req/s`)
    console.log(`  latency p50: ${pct(50)} ms`)
    console.log(`  latency p95: ${pct(95)} ms`)
    console.log(`  latency p99: ${pct(99)} ms`)
    console.log(`  latency max: ${latencies[latencies.length - 1]} ms`)
}

// ─── main ───────────────────────────────────────────────────────────

async function main() {
    const cfg = loadConfig()
    console.log(`Target: ${cfg.baseUrl}  project=${cfg.projectId}\n`)

    const checks = await seedAndValidate(cfg)
    console.log('\nValidation:')
    let allPass = true
    for (const c of checks) {
        console.log(`  ${c.pass ? '✓' : '✗'} ${c.name} — ${c.detail}`)
        if (!c.pass) allPass = false
    }

    await loadTest(cfg)

    console.log(`\n${allPass ? '✓ VALIDATION PASSED' : '✗ VALIDATION FAILED'}`)
    process.exit(allPass ? 0 : 1)
}

main().catch((e) => {
    console.error(e)
    process.exit(1)
})
