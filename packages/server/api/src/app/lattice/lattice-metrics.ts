/**
 * Lattice — minimal Prometheus-format metrics exposer.
 *
 * Zero dependencies. Implements just enough of the Prometheus text
 * exposition format (counters, histograms, gauges + labels) to give
 * operators scrapable telemetry without pulling in `prom-client` for
 * a single feature module. When the platform adopts a shared metrics
 * library (likely prom-client when a second module needs it), the
 * registry/render functions here can be deleted and the metric
 * instances swapped to its types — call sites stay the same.
 *
 * Concurrency: counters/gauges use plain JS numbers (no atomics
 * needed because Node executes JS single-threaded; the runtime
 * yields only at await points and these increments are sync).
 *
 * Metric naming follows the prom convention:
 *   - `_total` suffix on counters
 *   - `_seconds` suffix on duration histograms
 *   - lowercase + underscores
 */

const HISTOGRAM_BUCKETS_SECONDS = [
    0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10,
]

type LabelMap = Record<string, string | number>

class Counter {
    private series = new Map<string, number>()

    constructor(public name: string, public help: string) {}

    inc(labels: LabelMap = {}, by = 1): void {
        const k = serializeLabels(labels)
        this.series.set(k, (this.series.get(k) ?? 0) + by)
    }

    render(): string {
        const out: string[] = [
            `# HELP ${this.name} ${this.help}`,
            `# TYPE ${this.name} counter`,
        ]
        for (const [k, v] of this.series) {
            out.push(`${this.name}${k} ${v}`)
        }
        return out.join('\n')
    }
}

class Gauge {
    private series = new Map<string, number>()

    constructor(public name: string, public help: string) {}

    set(value: number, labels: LabelMap = {}): void {
        this.series.set(serializeLabels(labels), value)
    }

    render(): string {
        const out: string[] = [
            `# HELP ${this.name} ${this.help}`,
            `# TYPE ${this.name} gauge`,
        ]
        for (const [k, v] of this.series) {
            out.push(`${this.name}${k} ${v}`)
        }
        return out.join('\n')
    }
}

class Histogram {
    private series = new Map<string, { counts: number[], sum: number, total: number }>()

    constructor(public name: string, public help: string, public buckets: number[] = HISTOGRAM_BUCKETS_SECONDS) {}

    observe(value: number, labels: LabelMap = {}): void {
        const k = serializeLabels(labels)
        let cell = this.series.get(k)
        if (!cell) {
            cell = { counts: this.buckets.map(() => 0), sum: 0, total: 0 }
            this.series.set(k, cell)
        }
        cell.sum += value
        cell.total += 1
        for (let i = 0; i < this.buckets.length; i += 1) {
            if (value <= this.buckets[i]) cell.counts[i] += 1
        }
    }

    render(): string {
        const out: string[] = [
            `# HELP ${this.name} ${this.help}`,
            `# TYPE ${this.name} histogram`,
        ]
        for (const [k, cell] of this.series) {
            // observe() already accumulates: an observation is counted
            // in every bucket >= its value, so cell.counts[i] IS already
            // the cumulative count for bucket le=buckets[i]. The prom
            // text format expects cumulative counts, so we emit as-is.
            for (let i = 0; i < this.buckets.length; i += 1) {
                out.push(`${this.name}_bucket${withLabel(k, 'le', String(this.buckets[i]))} ${cell.counts[i]}`)
            }
            out.push(`${this.name}_bucket${withLabel(k, 'le', '+Inf')} ${cell.total}`)
            out.push(`${this.name}_sum${k} ${cell.sum}`)
            out.push(`${this.name}_count${k} ${cell.total}`)
        }
        return out.join('\n')
    }
}

function serializeLabels(labels: LabelMap): string {
    const keys = Object.keys(labels).sort()
    if (keys.length === 0) return ''
    const parts = keys.map((k) => `${k}="${escapeLabel(String(labels[k]))}"`)
    return `{${parts.join(',')}}`
}

function withLabel(existing: string, key: string, value: string): string {
    const inner = `${key}="${escapeLabel(value)}"`
    if (existing === '') return `{${inner}}`
    // Insert into the existing {a="x",b="y"} block.
    return `${existing.slice(0, -1)},${inner}}`
}

function escapeLabel(v: string): string {
    return v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
}

// ─── Lattice metric instances ────────────────────────────────────────

/** A pattern record was inserted into the memory store. */
export const patternsExtractedTotal = new Counter(
    'lattice_patterns_extracted_total',
    'Behavior pattern records inserted by the extractor.',
)

/** A stale pattern record was superseded (active=false, status=SUPERSEDED). */
export const patternsSupersededTotal = new Counter(
    'lattice_patterns_superseded_total',
    'Behavior pattern records superseded during extraction.',
)

/** A pattern_break contact event was emitted. */
export const breaksEmittedTotal = new Counter(
    'lattice_breaks_emitted_total',
    'Pattern-break events emitted into the contact-event stream.',
)

/** A pattern-break emit was skipped (claim race lost or another worker
 *  already handled the slot). */
export const breaksSkippedTotal = new Counter(
    'lattice_breaks_skipped_total',
    'Pattern-break emits skipped due to claim race / concurrent worker.',
)

/** A pattern was retired after MAX_CONSECUTIVE_MISSES. */
export const patternsRetiredTotal = new Counter(
    'lattice_patterns_retired_total',
    'Patterns retired after the consecutive-miss threshold.',
)

/** Monitor tick outcomes — completed | skipped (lock held) | failed. */
export const monitorTicksTotal = new Counter(
    'lattice_monitor_ticks_total',
    'Monitor tick invocations bucketed by outcome.',
)

/** Extractor wall-clock runtime per call. */
export const extractDurationSeconds = new Histogram(
    'lattice_extract_duration_seconds',
    'Wall-clock duration of /patterns/extract calls.',
)

/** Monitor tick wall-clock runtime. */
export const monitorTickDurationSeconds = new Histogram(
    'lattice_monitor_tick_duration_seconds',
    'Wall-clock duration of monitor ticks (excludes lock-skip path).',
)

/** Retrieval bundle assembly time. The hot path the Rust crate is
 *  built to optimise — chart this alongside the Rust gRPC histogram
 *  to see the cutover impact. */
export const contextAssemblyDurationSeconds = new Histogram(
    'lattice_context_assembly_duration_seconds',
    'GetContactContext bundle assembly time (TS in-process path).',
)

/** Current count of active behavior_pattern items across the deployment. */
export const activePatternsGauge = new Gauge(
    'lattice_active_patterns',
    'Active behavior_pattern items (status=confirmed, metadata.active=true).',
)

/** Patterns past their nextExpectedAt + tolerance, awaiting the next monitor tick. */
export const patternsDueGauge = new Gauge(
    'lattice_patterns_due',
    'Active patterns with elapsed nextExpectedAt + tolerance.',
)

// ─── Pre-emptive prediction (PPA-41 claim 3) ─────────────────────────

/** Pattern-at-risk events emitted by the heuristic scorer. */
export const atRiskEmittedTotal = new Counter(
    'lattice_at_risk_emitted_total',
    'Pattern-at-risk events emitted by the pre-emptive prediction layer.',
)

/** Patterns scored but below the risk threshold (no emit). */
export const atRiskSkippedTotal = new Counter(
    'lattice_at_risk_skipped_total',
    'Patterns scored but below the risk-emit threshold (or claim race lost).',
)

/** Daily prediction tick wall-clock runtime. */
export const predictionTickDurationSeconds = new Histogram(
    'lattice_prediction_tick_duration_seconds',
    'Wall-clock duration of pre-emptive prediction ticks.',
)

/** Tick outcomes — completed | skipped (lock held) | failed. */
export const predictionTicksTotal = new Counter(
    'lattice_prediction_ticks_total',
    'Pre-emptive prediction tick invocations bucketed by outcome.',
)

/** Render the Lattice metric set as Prometheus text format. */
export function renderLatticeMetrics(): string {
    return [
        patternsExtractedTotal,
        patternsSupersededTotal,
        breaksEmittedTotal,
        breaksSkippedTotal,
        patternsRetiredTotal,
        monitorTicksTotal,
        extractDurationSeconds,
        monitorTickDurationSeconds,
        contextAssemblyDurationSeconds,
        activePatternsGauge,
        patternsDueGauge,
        atRiskEmittedTotal,
        atRiskSkippedTotal,
        predictionTickDurationSeconds,
        predictionTicksTotal,
    ].map((m) => m.render()).join('\n\n') + '\n'
}
