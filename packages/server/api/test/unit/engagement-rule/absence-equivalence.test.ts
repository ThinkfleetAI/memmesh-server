import { describe, expect, it } from 'vitest'
import { isAbsenceDue } from '@thinkfleet/engagement-core'

/**
 * Side-by-side equivalence: the extracted `isAbsenceDue` MUST produce
 * identical verdicts to the backend's pre-extraction inline math on a
 * grid of realistic inputs.
 *
 * The reference implementation below is a verbatim copy of what
 * `engagement-rule-service.ts` did before this PR's wiring commit:
 *
 *   const cutoff = new Date()
 *   cutoff.setDate(cutoff.getDate() - absenceConfig.absenceDays)
 *   fires = (!lastEvent) || (new Date(lastEvent.occurredAt) < cutoff)
 *
 * We freeze this copy here so the test fails if engagement-core's helper
 * ever drifts from it. If we ever intentionally change absence semantics
 * in engagement-core, this file must change too — and that change is the
 * loudest possible review signal that customer-visible behavior is shifting.
 */
function referenceInlineImpl(params: {
    lastEventAt: Date | null
    absenceDays: number
    now: Date
}): boolean {
    const { lastEventAt, absenceDays, now } = params
    const cutoff = new Date(now.getTime())
    cutoff.setDate(cutoff.getDate() - absenceDays)
    if (lastEventAt === null) return true
    return lastEventAt < cutoff
}

/** Grid of realistic scenarios — every combination we'd expect in prod. */
function grid(): Array<{
    label: string
    lastEventAt: Date | null
    absenceDays: number
    now: Date
}> {
    const NOW = new Date('2026-04-19T12:00:00Z')

    const daysAgo = (n: number) => {
        const d = new Date(NOW.getTime())
        d.setDate(d.getDate() - n)
        return d
    }

    const cutoffMinus = (days: number, msShift: number) => {
        const c = new Date(NOW.getTime())
        c.setDate(c.getDate() - days)
        return new Date(c.getTime() + msShift)
    }

    const cases: Array<{
        label: string
        lastEventAt: Date | null
        absenceDays: number
        now: Date
    }> = []

    for (const absenceDays of [1, 3, 7, 14, 30, 60, 90]) {
        cases.push({ label: `null lastEventAt, ${absenceDays}d`, lastEventAt: null, absenceDays, now: NOW })
        cases.push({ label: `1ms before cutoff, ${absenceDays}d`, lastEventAt: cutoffMinus(absenceDays, -1), absenceDays, now: NOW })
        cases.push({ label: `exactly cutoff, ${absenceDays}d`, lastEventAt: cutoffMinus(absenceDays, 0), absenceDays, now: NOW })
        cases.push({ label: `1ms after cutoff, ${absenceDays}d`, lastEventAt: cutoffMinus(absenceDays, 1), absenceDays, now: NOW })
        cases.push({ label: `1 min after cutoff, ${absenceDays}d`, lastEventAt: cutoffMinus(absenceDays, 60 * 1000), absenceDays, now: NOW })
        cases.push({ label: `1 hour after cutoff, ${absenceDays}d`, lastEventAt: cutoffMinus(absenceDays, 3600 * 1000), absenceDays, now: NOW })
        cases.push({ label: `1 day after cutoff, ${absenceDays}d`, lastEventAt: cutoffMinus(absenceDays, 86400 * 1000), absenceDays, now: NOW })
        cases.push({ label: `far before cutoff (${absenceDays * 2}d ago), ${absenceDays}d`, lastEventAt: daysAgo(absenceDays * 2), absenceDays, now: NOW })
        cases.push({ label: `future lastEventAt (clock skew), ${absenceDays}d`, lastEventAt: new Date(NOW.getTime() + 3600 * 1000), absenceDays, now: NOW })
    }

    return cases
}

describe('isAbsenceDue — backend equivalence', () => {
    const cases = grid()

    it.each(cases)('$label matches the pre-extraction inline math', ({ lastEventAt, absenceDays, now }) => {
        const extracted = isAbsenceDue({ lastEventAt, absenceDays, now })
        const reference = referenceInlineImpl({ lastEventAt, absenceDays, now })
        expect(extracted).toBe(reference)
    })
})
