import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Lattice — metrics module unit tests.
 *
 * Spot-checks the zero-dep Prometheus text-format exposer:
 *   - Counter increments + label cardinality
 *   - Histogram bucket cumulativity (canary against off-by-one)
 *   - Gauge set/overwrite
 *   - Render output is valid prom-format (HELP / TYPE / sample lines)
 *
 * Each test gets a fresh module (vi.resetModules) so state from one
 * test doesn't leak counters into the next.
 */

type MetricsModule = typeof import('../../../src/app/lattice/lattice-metrics')

async function loadModule(): Promise<MetricsModule> {
    vi.resetModules()
    return import('../../../src/app/lattice/lattice-metrics')
}

afterEach(() => {
    vi.resetModules()
})

describe('Counter', () => {
    it('increments labelled series independently', async () => {
        const m = await loadModule()
        m.patternsExtractedTotal.inc({ kind: 'recurring_purchase' })
        m.patternsExtractedTotal.inc({ kind: 'recurring_purchase' })
        m.patternsExtractedTotal.inc({ kind: 'day_of_week' })
        const out = m.renderLatticeMetrics()
        expect(out).toContain('lattice_patterns_extracted_total{kind="recurring_purchase"} 2')
        expect(out).toContain('lattice_patterns_extracted_total{kind="day_of_week"} 1')
    })

    it('emits HELP and TYPE lines per metric', async () => {
        const m = await loadModule()
        m.patternsExtractedTotal.inc({ kind: 'bundle' })
        const out = m.renderLatticeMetrics()
        expect(out).toContain('# HELP lattice_patterns_extracted_total')
        expect(out).toContain('# TYPE lattice_patterns_extracted_total counter')
    })
})

describe('Histogram', () => {
    it('emits cumulative buckets ending in +Inf', async () => {
        const m = await loadModule()
        // Three observations: 5ms, 50ms, 500ms.
        m.extractDurationSeconds.observe(0.005)
        m.extractDurationSeconds.observe(0.05)
        m.extractDurationSeconds.observe(0.5)
        const out = m.renderLatticeMetrics()
        // 5ms ≤ 0.005 bucket ⇒ count 1
        expect(out).toMatch(/lattice_extract_duration_seconds_bucket\{le="0\.005"\} 1/)
        // 5ms + 50ms ≤ 0.05 bucket ⇒ count 2
        expect(out).toMatch(/lattice_extract_duration_seconds_bucket\{le="0\.05"\} 2/)
        // All three ≤ 0.5 bucket ⇒ count 3
        expect(out).toMatch(/lattice_extract_duration_seconds_bucket\{le="0\.5"\} 3/)
        // +Inf bucket = total = 3
        expect(out).toMatch(/lattice_extract_duration_seconds_bucket\{le="\+Inf"\} 3/)
        expect(out).toMatch(/lattice_extract_duration_seconds_count 3/)
        expect(out).toContain('lattice_extract_duration_seconds_sum 0.555')
    })
})

describe('Gauge', () => {
    it('overwrites the prior value rather than accumulating', async () => {
        const m = await loadModule()
        m.activePatternsGauge.set(100)
        m.activePatternsGauge.set(42)
        const out = m.renderLatticeMetrics()
        expect(out).toContain('lattice_active_patterns 42')
        expect(out).not.toContain('lattice_active_patterns 100')
    })
})

describe('renderLatticeMetrics', () => {
    it('renders all 11 declared metrics on a fresh registry', async () => {
        const m = await loadModule()
        const out = m.renderLatticeMetrics()
        const expectedNames = [
            'lattice_patterns_extracted_total',
            'lattice_patterns_superseded_total',
            'lattice_breaks_emitted_total',
            'lattice_breaks_skipped_total',
            'lattice_patterns_retired_total',
            'lattice_monitor_ticks_total',
            'lattice_extract_duration_seconds',
            'lattice_monitor_tick_duration_seconds',
            'lattice_context_assembly_duration_seconds',
            'lattice_active_patterns',
            'lattice_patterns_due',
        ]
        for (const name of expectedNames) {
            expect(out).toContain(`# HELP ${name}`)
            expect(out).toContain(`# TYPE ${name}`)
        }
    })

    it('escapes quotes and backslashes in label values', async () => {
        const m = await loadModule()
        m.breaksSkippedTotal.inc({ kind: 'recurring_purchase', reason: 'said "no"' })
        const out = m.renderLatticeMetrics()
        expect(out).toContain('reason="said \\"no\\""')
    })
})
