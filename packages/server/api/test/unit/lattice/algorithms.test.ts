import { BehaviorPatternKind, DayOfWeek } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import {
    averageOrderValue,
    extractBundles,
    extractChannelPreference,
    extractDayOfWeek,
    extractProductPreference,
    extractRecurringPurchase,
    extractSendTimePreference,
    extractTimeOfDay,
    localizeTimestamp,
    nextOccurrenceIso,
    PurchaseEvent,
} from '../../../src/app/lattice/lattice-extractor-algorithms'

/**
 * Lattice — pure algorithm unit tests.
 *
 * The seven detection algorithms are correctness-critical: a false
 * positive emits a marketing message a customer never asked for, a
 * false negative misses revenue. Each test pins a specific threshold
 * boundary or shape constraint so future tuning has a tight feedback
 * loop on what changed.
 *
 * Threshold reference (from lattice-extractor-algorithms.ts):
 *   recurring_purchase    — n_intervals ≥ 4, mode_share ≥ 0.6
 *   day_of_week           — n ≥ 6, peak_share ≥ 0.5
 *   time_of_day           — n ≥ 6, hour_span ≤ 4, coverage ≥ 0.5
 *   product_preference    — n ≥ 4 orders w/ products, top_share ≥ 0.6
 *   bundle                — pair_count ≥ 3, co_occurrence ≥ 0.5
 *   send_time_preference  — n ≥ 4 engagement events, peak_share ≥ 0.5
 *   channel_preference    — n ≥ 4 sent events, redemption_rate ≥ 0.5
 *
 * Conventions:
 *   - "CONTACT" is a fixed UUID-shaped string for assertions.
 *   - "WINDOW_DAYS" mirrors the prod default (90) so timing-relative
 *     fields look realistic.
 *   - Helpers like `weeklyPurchases()` build canonical event sequences
 *     so a typo in one fixture can't poison every test.
 */

const CONTACT = 'cnt_test123'
const WINDOW_DAYS = 90
const ANCHOR = new Date('2026-04-19T00:00:00Z').getTime()

// ─── Fixture helpers ─────────────────────────────────────────────────

/** Build N purchase events spaced `intervalDays` apart starting from
 *  `daysAgo` and walking forward. The most recent event is therefore
 *  exactly `daysAgo - (n-1)*intervalDays` days back. */
function periodicPurchases(opts: {
    n: number
    intervalDays: number
    daysAgo?: number
    items?: Array<{ name: string, price?: number }>
    total?: number
    currency?: string
}): PurchaseEvent[] {
    const start = ANCHOR - (opts.daysAgo ?? opts.n * opts.intervalDays) * 86_400_000
    const out: PurchaseEvent[] = []
    for (let i = 0; i < opts.n; i++) {
        out.push({
            occurredAtIso: new Date(start + i * opts.intervalDays * 86_400_000).toISOString(),
            items: opts.items,
            total: opts.total,
            currency: opts.currency,
        })
    }
    return out
}

/** Build N purchase events on a given weekday (UTC) at noon. Each
 *  event is one week apart so day-of-week-only patterns can be tested
 *  without periodicity coupling. */
function weeklyOnWeekday(weekday: DayOfWeek, n: number): PurchaseEvent[] {
    // April 19 2026 is a Sunday (weekday=0). Adjust the anchor to land on
    // the requested weekday + step weekly from there.
    const offset = ((weekday - 0 + 7) % 7) * 86_400_000
    const out: PurchaseEvent[] = []
    for (let i = 0; i < n; i++) {
        out.push({
            occurredAtIso: new Date(ANCHOR + offset + i * 7 * 86_400_000).toISOString(),
        })
    }
    return out
}

// ─── Algorithm 1: extractRecurringPurchase ───────────────────────────

describe('extractRecurringPurchase', () => {
    it('detects a clean weekly cadence (5 events, all 7-day intervals)', () => {
        const events = periodicPurchases({ n: 5, intervalDays: 7 })
        const out = extractRecurringPurchase(events, CONTACT, undefined, WINDOW_DAYS)
        expect(out).not.toBeNull()
        expect(out!.patternKind).toBe(BehaviorPatternKind.RECURRING_PURCHASE)
        expect(out!.cadence?.periodDays).toBe(7)
        expect(out!.confidence).toBe(1.0)
        expect(out!.contactId).toBe(CONTACT)
        expect(out!.active).toBe(true)
        expect(out!.consecutiveMisses).toBe(0)
    })

    it('returns null below the n_intervals ≥ 4 threshold', () => {
        // 4 events = 3 intervals — one short of the floor.
        const events = periodicPurchases({ n: 4, intervalDays: 7 })
        expect(extractRecurringPurchase(events, CONTACT, undefined, WINDOW_DAYS)).toBeNull()
    })

    it('returns null when modal-share is below 0.6', () => {
        // 2 events at 7d, 2 at 5d, 2 at 14d → no dominant mode.
        const e0 = ANCHOR
        const intervals = [7, 5, 14, 7, 5]
        const events: PurchaseEvent[] = [{ occurredAtIso: new Date(e0).toISOString() }]
        let cursor = e0
        for (const d of intervals) {
            cursor += d * 86_400_000
            events.push({ occurredAtIso: new Date(cursor).toISOString() })
        }
        // 6 events = 5 intervals → counts: 7×2, 5×2, 14×1 → mode 7 with 2/5 = 0.4 share.
        expect(extractRecurringPurchase(events, CONTACT, undefined, WINDOW_DAYS)).toBeNull()
    })

    it('sets nextExpectedAt = lastObservedAt + periodDays', () => {
        const events = periodicPurchases({ n: 5, intervalDays: 7 })
        const out = extractRecurringPurchase(events, CONTACT, undefined, WINDOW_DAYS)
        const last = events[events.length - 1].occurredAtIso
        const expected = new Date(Date.parse(last) + 7 * 86_400_000).toISOString()
        expect(out!.nextExpectedAt).toBe(expected)
    })

    it('bakes averageOrderValue + suggestedOffer when totals are provided', () => {
        const events = periodicPurchases({ n: 5, intervalDays: 7, total: 40, currency: 'USD' })
        const out = extractRecurringPurchase(events, CONTACT, undefined, WINDOW_DAYS)
        expect(out!.averageOrderValue).toBe(40)
        expect(out!.averageOrderCurrency).toBe('USD')
        // 10% of $40 = $4.00.
        expect(out!.suggestedOffer).toEqual({ amount: 4, currency: 'USD' })
    })

    it('caps suggestedOffer at $50 even on outlier orders', () => {
        const events = periodicPurchases({ n: 5, intervalDays: 7, total: 5_000, currency: 'USD' })
        const out = extractRecurringPurchase(events, CONTACT, undefined, WINDOW_DAYS)
        expect(out!.suggestedOffer?.amount).toBe(50)
    })

    it('omits offer fields when no totals are present', () => {
        const events = periodicPurchases({ n: 5, intervalDays: 7 })
        const out = extractRecurringPurchase(events, CONTACT, undefined, WINDOW_DAYS)
        expect(out!.averageOrderValue).toBeUndefined()
        expect(out!.suggestedOffer).toBeUndefined()
    })
})

// ─── Algorithm 2: extractDayOfWeek ───────────────────────────────────

describe('extractDayOfWeek', () => {
    it('detects a Friday-dominant pattern', () => {
        // Build 8 events: 6 on Friday, 2 on other days. peak_share = 6/8 = 0.75.
        const fridays = weeklyOnWeekday(5, 6) // Friday = 5
        const others: PurchaseEvent[] = [
            { occurredAtIso: new Date(ANCHOR + 1 * 86_400_000).toISOString() }, // Monday
            { occurredAtIso: new Date(ANCHOR + 3 * 86_400_000).toISOString() }, // Wednesday
        ]
        const out = extractDayOfWeek([...fridays, ...others], CONTACT, undefined, WINDOW_DAYS)
        expect(out).not.toBeNull()
        expect(out!.patternKind).toBe(BehaviorPatternKind.DAY_OF_WEEK)
        expect(out!.cadence?.dayOfWeek).toBe(5)
        expect(out!.confidence).toBeCloseTo(0.75, 2)
    })

    it('returns null below n ≥ 6', () => {
        const fridays = weeklyOnWeekday(5, 5)
        expect(extractDayOfWeek(fridays, CONTACT, undefined, WINDOW_DAYS)).toBeNull()
    })

    it('returns null when peak day is not ≥ 50% of events', () => {
        // 8 events evenly across 4 days — peak is 2/8 = 0.25, well below threshold.
        const events: PurchaseEvent[] = []
        for (let day = 0; day < 4; day++) {
            for (let i = 0; i < 2; i++) {
                events.push({ occurredAtIso: new Date(ANCHOR + day * 86_400_000 + i * 7 * 86_400_000).toISOString() })
            }
        }
        expect(extractDayOfWeek(events, CONTACT, undefined, WINDOW_DAYS)).toBeNull()
    })
})

// ─── Algorithm 3: extractTimeOfDay ───────────────────────────────────

describe('extractTimeOfDay', () => {
    it('detects an evening (18:00 ± 1h) cluster', () => {
        // 8 events between 17:00 and 19:00 UTC across 8 different days.
        const events: PurchaseEvent[] = []
        for (let i = 0; i < 8; i++) {
            const hour = i % 3 === 0 ? 17 : i % 3 === 1 ? 18 : 19
            const d = new Date(ANCHOR + i * 86_400_000)
            d.setUTCHours(hour, 0, 0, 0)
            events.push({ occurredAtIso: d.toISOString() })
        }
        const out = extractTimeOfDay(events, CONTACT, undefined, WINDOW_DAYS)
        expect(out).not.toBeNull()
        expect(out!.patternKind).toBe(BehaviorPatternKind.TIME_OF_DAY)
        expect(out!.cadence?.timeOfDayLocal).toMatch(/^(17|18|19):00$/)
        expect(out!.toleranceMinutes).toBe(120)
        // nextExpectedAt is null for time-of-day alone — composes with day_of_week.
        expect(out!.nextExpectedAt).toBeNull()
    })

    it('rejects a wide cluster (span > 4h)', () => {
        // 8 events spread evenly across 8 different hours: 09 13 17 21 …
        const events: PurchaseEvent[] = []
        const hours = [9, 13, 17, 21, 9, 13, 17, 21]
        hours.forEach((h, i) => {
            const d = new Date(ANCHOR + i * 86_400_000)
            d.setUTCHours(h, 0, 0, 0)
            events.push({ occurredAtIso: d.toISOString() })
        })
        expect(extractTimeOfDay(events, CONTACT, undefined, WINDOW_DAYS)).toBeNull()
    })

    it('returns null below n ≥ 6', () => {
        const events = periodicPurchases({ n: 5, intervalDays: 7 })
        expect(extractTimeOfDay(events, CONTACT, undefined, WINDOW_DAYS)).toBeNull()
    })
})

// ─── Algorithm 4: extractProductPreference ───────────────────────────

describe('extractProductPreference', () => {
    it('detects a dominant product (sausage in 6 of 7 orders)', () => {
        const events: PurchaseEvent[] = []
        for (let i = 0; i < 6; i++) {
            events.push({
                occurredAtIso: new Date(ANCHOR + i * 86_400_000).toISOString(),
                items: [{ name: 'Sausage Pizza' }],
            })
        }
        // One outlier order with no sausage.
        events.push({
            occurredAtIso: new Date(ANCHOR + 7 * 86_400_000).toISOString(),
            items: [{ name: 'Cheese Pizza' }],
        })
        const out = extractProductPreference(events, CONTACT, WINDOW_DAYS)
        expect(out).not.toBeNull()
        expect(out!.patternKind).toBe(BehaviorPatternKind.PRODUCT_PREFERENCE)
        // Names are lowercased by the algorithm.
        expect(out!.productExternalIds).toEqual(['sausage pizza'])
        expect(out!.confidence).toBeCloseTo(6 / 7, 2)
    })

    it('returns null below n ≥ 4 observations', () => {
        const events: PurchaseEvent[] = []
        for (let i = 0; i < 3; i++) {
            events.push({
                occurredAtIso: new Date(ANCHOR + i * 86_400_000).toISOString(),
                items: [{ name: 'Sausage Pizza' }],
            })
        }
        expect(extractProductPreference(events, CONTACT, WINDOW_DAYS)).toBeNull()
    })

    it('returns null when no product dominates ≥ 60%', () => {
        // 8 orders, each a different product → no dominant pick.
        const events: PurchaseEvent[] = []
        for (let i = 0; i < 8; i++) {
            events.push({
                occurredAtIso: new Date(ANCHOR + i * 86_400_000).toISOString(),
                items: [{ name: `Product ${i}` }],
            })
        }
        expect(extractProductPreference(events, CONTACT, WINDOW_DAYS)).toBeNull()
    })

    it('counts a product once per order even when it appears multiple times', () => {
        // 5 orders, sausage appears twice in each. Should count as 5,
        // not 10 — dominance = 5/5 = 1.0.
        const events: PurchaseEvent[] = []
        for (let i = 0; i < 5; i++) {
            events.push({
                occurredAtIso: new Date(ANCHOR + i * 86_400_000).toISOString(),
                items: [{ name: 'Sausage' }, { name: 'Sausage' }],
            })
        }
        const out = extractProductPreference(events, CONTACT, WINDOW_DAYS)
        expect(out).not.toBeNull()
        expect(out!.observationCount).toBe(5)
        expect(out!.confidence).toBe(1)
    })
})

// ─── Algorithm 5: extractBundles ─────────────────────────────────────

describe('extractBundles', () => {
    it('detects a bundle pair appearing in 4 of 5 multi-item orders', () => {
        const events: PurchaseEvent[] = []
        for (let i = 0; i < 4; i++) {
            events.push({
                occurredAtIso: new Date(ANCHOR + i * 86_400_000).toISOString(),
                items: [{ name: 'Pizza' }, { name: 'Garlic Bread' }],
            })
        }
        events.push({
            occurredAtIso: new Date(ANCHOR + 4 * 86_400_000).toISOString(),
            items: [{ name: 'Pizza' }, { name: 'Soda' }], // breaks the pair
        })
        const out = extractBundles(events, CONTACT, WINDOW_DAYS)
        expect(out.length).toBeGreaterThanOrEqual(1)
        const bundle = out.find((b) => b.productExternalIds?.includes('pizza') && b.productExternalIds?.includes('garlic bread'))
        expect(bundle).toBeDefined()
        expect(bundle!.patternKind).toBe(BehaviorPatternKind.BUNDLE)
        expect(bundle!.productExternalIds).toEqual(['garlic bread', 'pizza']) // alphabetical
    })

    it('skips pairs that appear in fewer than 3 orders', () => {
        const events: PurchaseEvent[] = []
        // Only 2 orders with the pair.
        for (let i = 0; i < 2; i++) {
            events.push({
                occurredAtIso: new Date(ANCHOR + i * 86_400_000).toISOString(),
                items: [{ name: 'Pizza' }, { name: 'Garlic Bread' }],
            })
        }
        expect(extractBundles(events, CONTACT, WINDOW_DAYS)).toEqual([])
    })

    it('returns empty when no order has multiple items', () => {
        const events: PurchaseEvent[] = []
        for (let i = 0; i < 5; i++) {
            events.push({
                occurredAtIso: new Date(ANCHOR + i * 86_400_000).toISOString(),
                items: [{ name: 'Pizza' }],
            })
        }
        expect(extractBundles(events, CONTACT, WINDOW_DAYS)).toEqual([])
    })

    it('does not double-count duplicates within a single order', () => {
        // 3 orders with pizza+garlic_bread, but pizza appears twice in
        // each order. Co-occurrence should still be 1.0, not >1.
        const events: PurchaseEvent[] = []
        for (let i = 0; i < 3; i++) {
            events.push({
                occurredAtIso: new Date(ANCHOR + i * 86_400_000).toISOString(),
                items: [{ name: 'Pizza' }, { name: 'Pizza' }, { name: 'Garlic Bread' }],
            })
        }
        const out = extractBundles(events, CONTACT, WINDOW_DAYS)
        const bundle = out.find((b) => b.productExternalIds?.includes('pizza'))
        expect(bundle?.confidence).toBe(1)
    })
})

// ─── Algorithm 6: extractSendTimePreference ──────────────────────────

describe('extractSendTimePreference', () => {
    it('detects an 8am engagement peak', () => {
        const events = []
        for (let i = 0; i < 6; i++) {
            const d = new Date(ANCHOR + i * 86_400_000)
            d.setUTCHours(8, 0, 0, 0)
            events.push({ occurredAtIso: d.toISOString() })
        }
        // Two off-hour events to dilute slightly but stay above threshold.
        events.push({ occurredAtIso: new Date(ANCHOR + 7 * 86_400_000 + 14 * 3_600_000).toISOString() })
        const out = extractSendTimePreference(events, CONTACT, undefined, WINDOW_DAYS)
        expect(out).not.toBeNull()
        expect(out!.patternKind).toBe(BehaviorPatternKind.SEND_TIME_PREFERENCE)
        expect(out!.cadence?.timeOfDayLocal).toBe('08:00')
        expect(out!.confidence).toBeGreaterThanOrEqual(0.5)
    })

    it('returns null below n ≥ 4 engagement events', () => {
        const events = []
        for (let i = 0; i < 3; i++) {
            const d = new Date(ANCHOR + i * 86_400_000)
            d.setUTCHours(8, 0, 0, 0)
            events.push({ occurredAtIso: d.toISOString() })
        }
        expect(extractSendTimePreference(events, CONTACT, undefined, WINDOW_DAYS)).toBeNull()
    })

    it('returns null when no hour dominates ≥ 50%', () => {
        // 8 events evenly across 8 different hours.
        const events = []
        for (let i = 0; i < 8; i++) {
            const d = new Date(ANCHOR + i * 86_400_000)
            d.setUTCHours(i, 0, 0, 0)
            events.push({ occurredAtIso: d.toISOString() })
        }
        expect(extractSendTimePreference(events, CONTACT, undefined, WINDOW_DAYS)).toBeNull()
    })
})

// ─── Algorithm 7: extractChannelPreference ───────────────────────────

describe('extractChannelPreference', () => {
    it('picks SMS when its redemption rate is highest', () => {
        const sent = [
            { channel: 'SMS' }, { channel: 'SMS' }, { channel: 'SMS' }, { channel: 'SMS' },
            { channel: 'EMAIL' }, { channel: 'EMAIL' },
        ]
        const redeemed = [
            { occurredAtIso: new Date(ANCHOR).toISOString(), channel: 'SMS' },
            { occurredAtIso: new Date(ANCHOR).toISOString(), channel: 'SMS' },
            { occurredAtIso: new Date(ANCHOR).toISOString(), channel: 'SMS' },
        ]
        const out = extractChannelPreference(sent, redeemed, CONTACT, WINDOW_DAYS)
        expect(out).not.toBeNull()
        expect(out!.patternKind).toBe(BehaviorPatternKind.CHANNEL_PREFERENCE)
        expect(out!.preferredChannel).toBe('SMS')
        expect(out!.confidence).toBe(0.75) // 3 redeemed / 4 sent
    })

    it('returns null below n ≥ 4 sent events total', () => {
        const sent = [{ channel: 'SMS' }, { channel: 'EMAIL' }]
        const redeemed = [{ occurredAtIso: new Date(ANCHOR).toISOString(), channel: 'SMS' }]
        expect(extractChannelPreference(sent, redeemed, CONTACT, WINDOW_DAYS)).toBeNull()
    })

    it('returns null when no channel hits ≥ 50% redemption', () => {
        const sent = [
            { channel: 'SMS' }, { channel: 'SMS' }, { channel: 'SMS' }, { channel: 'SMS' },
            { channel: 'EMAIL' }, { channel: 'EMAIL' },
        ]
        // Only 1 of 4 SMS redeemed → 0.25 rate.
        const redeemed = [{ occurredAtIso: new Date(ANCHOR).toISOString(), channel: 'SMS' }]
        expect(extractChannelPreference(sent, redeemed, CONTACT, WINDOW_DAYS)).toBeNull()
    })

    it('ignores sends with no channel field', () => {
        const sent = [{}, {}, {}, { channel: 'SMS' }]
        const redeemed = [{ occurredAtIso: new Date(ANCHOR).toISOString(), channel: 'SMS' }]
        // Only 1 SMS sent → below the per-channel min sample size of 2.
        expect(extractChannelPreference(sent, redeemed, CONTACT, WINDOW_DAYS)).toBeNull()
    })
})

// ─── Helper: averageOrderValue ───────────────────────────────────────

describe('averageOrderValue', () => {
    it('returns null on empty input', () => {
        expect(averageOrderValue([])).toBeNull()
    })

    it('returns null when no event has a positive total', () => {
        expect(averageOrderValue([{ occurredAtIso: 'x' }, { occurredAtIso: 'y', total: 0 }])).toBeNull()
    })

    it('averages only events with positive totals', () => {
        const out = averageOrderValue([
            { occurredAtIso: 'a', total: 10, currency: 'USD' },
            { occurredAtIso: 'b', total: 30, currency: 'USD' },
            { occurredAtIso: 'c' }, // skipped
        ])
        expect(out).toEqual({ value: 20, currency: 'USD' })
    })

    it('falls back to USD when no event provides a currency', () => {
        const out = averageOrderValue([{ occurredAtIso: 'a', total: 10 }])
        expect(out).toEqual({ value: 10, currency: 'USD' })
    })
})

// ─── Helper: localizeTimestamp ───────────────────────────────────────

describe('localizeTimestamp', () => {
    it('returns UTC weekday/hour/minute when no timezone is provided', () => {
        // 2026-04-19T14:30:00Z is a Sunday at 14:30 UTC.
        const out = localizeTimestamp('2026-04-19T14:30:00Z', undefined)
        expect(out.weekday).toBe(0) // Sunday
        expect(out.hour).toBe(14)
        expect(out.minute).toBe(30)
    })

    it('shifts the hour for an east-coast (UTC-4) timezone', () => {
        // Same UTC instant, but New York is 10:30am Sunday.
        const out = localizeTimestamp('2026-04-19T14:30:00Z', 'America/New_York')
        expect(out.hour).toBe(10)
        expect(out.weekday).toBe(0) // Still Sunday
    })

    it('falls back to UTC when timezone string is invalid', () => {
        const out = localizeTimestamp('2026-04-19T14:30:00Z', 'Not/A_Real_Timezone')
        expect(out.hour).toBe(14)
        expect(out.weekday).toBe(0)
    })
})

// ─── Helper: nextOccurrenceIso ───────────────────────────────────────

describe('nextOccurrenceIso', () => {
    it('jumps to next week when "from" is already past the target weekday-hour', () => {
        // 2026-04-19 is Sunday. Asking for "next Sunday at 12:00" from
        // Sunday at 14:00 UTC must jump 7 days forward.
        const from = new Date('2026-04-19T14:00:00Z')
        const out = nextOccurrenceIso(from, 0, 12, 0, undefined)
        expect(out).toBe('2026-04-26T12:00:00.000Z')
    })

    it('finds the next Friday at 18:00 starting from a Tuesday', () => {
        // 2026-04-21 is Tuesday. Next Friday at 18:00 should be 2026-04-24.
        const from = new Date('2026-04-21T10:00:00Z')
        const out = nextOccurrenceIso(from, 5, 18, 0, undefined)
        expect(out).toBe('2026-04-24T18:00:00.000Z')
    })

    it('returns the same day when target is later that day', () => {
        // 2026-04-19 is Sunday. Asking for "next Sunday at 22:00" from
        // 12:00 same day should land at 22:00 same day.
        const from = new Date('2026-04-19T12:00:00Z')
        const out = nextOccurrenceIso(from, 0, 22, 0, undefined)
        expect(out).toBe('2026-04-19T22:00:00.000Z')
    })
})
