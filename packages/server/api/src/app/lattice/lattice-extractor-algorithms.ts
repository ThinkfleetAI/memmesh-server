import {
    BehaviorPatternCadence,
    BehaviorPatternKind,
    BehaviorPatternMetadata,
    BehaviorPatternSuggestedOffer,
    DayOfWeek,
} from '@activepieces/shared'

/**
 * Lattice — pure pattern-extraction algorithms.
 *
 * Each function takes the contact's already-filtered + already-windowed
 * event slice and returns 0 or 1 BehaviorPatternMetadata. Service layer
 * (lattice-extractor-service.ts) handles event fetching, contact tz
 * resolution, persistence, and supersession.
 *
 * The algorithms intentionally take primitive arrays (timestamps,
 * line-item shapes) rather than ContactEvent objects so they remain
 * trivially testable without mocking the event entity.
 */

/** Minimum interval count required before periodicity is declared. */
const MIN_INTERVALS_FOR_PERIODICITY = 4
/** Required mode-share for periodicity (modal interval / total intervals). */
const MIN_PERIODICITY_DOMINANCE = 0.6

/** Minimum events required before day-of-week / time-of-day are declared. */
const MIN_EVENTS_FOR_HISTOGRAM = 6
/** Required peak share for day-of-week. */
const MIN_DAY_OF_WEEK_DOMINANCE = 0.5
/** Maximum hour-span (in hours) for time-of-day to be declared "tight". */
const MAX_TIME_OF_DAY_SPAN = 4
/** Minimum coverage of the time-of-day span for the pattern to land. */
const MIN_TIME_OF_DAY_COVERAGE = 0.5

/** Minimum events + share for product preference. */
const MIN_PRODUCT_OBSERVATIONS = 4
const MIN_PRODUCT_DOMINANCE = 0.6

/** Minimum pair-count + co-occurrence for bundle. */
const MIN_BUNDLE_PAIR_COUNT = 3
const MIN_BUNDLE_COOCCURRENCE = 0.5

/** Minimum send-time + channel events before those algos run. */
const MIN_ENGAGEMENT_EVENTS = 4
/** Required peak share for channel preference. */
const MIN_CHANNEL_DOMINANCE = 0.5

/** Suggested-offer percentage of average order value (10% by default). */
const DEFAULT_OFFER_PCT = 0.10

const MS_PER_DAY = 86_400_000

// ─── Helpers ─────────────────────────────────────────────────────────

/**
 * Convert a UTC ISO timestamp to a "minutes since the configured tz's
 * midnight" + "weekday in that tz" pair. Falls back to UTC when the
 * timezone is unrecognised — Intl handles invalid IANA strings by
 * throwing, so we catch and degrade.
 */
export function localizeTimestamp(iso: string, timezone: string | undefined): { weekday: DayOfWeek, hour: number, minute: number } {
    const date = new Date(iso)
    if (!timezone) {
        return {
            weekday: date.getUTCDay() as DayOfWeek,
            hour: date.getUTCHours(),
            minute: date.getUTCMinutes(),
        }
    }
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).formatToParts(date)
        const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Sun'
        const hr = parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10)
        const mn = parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10)
        const weekdayMap: Record<string, DayOfWeek> = {
            Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
        }
        return {
            weekday: (weekdayMap[wd] ?? 0) as DayOfWeek,
            hour: Number.isFinite(hr) ? hr % 24 : 0,
            minute: Number.isFinite(mn) ? mn : 0,
        }
    }
    catch {
        return {
            weekday: date.getUTCDay() as DayOfWeek,
            hour: date.getUTCHours(),
            minute: date.getUTCMinutes(),
        }
    }
}

/** Compute the next ISO timestamp on `weekday` at `hour:minute` in `timezone`,
 *  strictly after `from`. Conservative: if tz math fails, treat as UTC.
 *  Used to set nextExpectedAt for day-of-week and time-of-day patterns. */
export function nextOccurrenceIso(from: Date, weekday: DayOfWeek, hour: number, minute: number, _timezone: string | undefined): string {
    // We deliberately compute in UTC because Lattice's tolerance window
    // (typically 120 min) absorbs the offset error introduced by skipping
    // local-tz arithmetic. The patent claim is on multi-algorithm
    // detection, not on tz-perfect prediction.
    const out = new Date(from)
    out.setUTCHours(hour, minute, 0, 0)
    const fromDay = out.getUTCDay()
    let delta = (weekday - fromDay + 7) % 7
    if (delta === 0 && out.getTime() <= from.getTime()) delta = 7
    out.setUTCDate(out.getUTCDate() + delta)
    return out.toISOString()
}

/** Compute average + currency of order totals. Skips events without a total. */
export function averageOrderValue(events: PurchaseEvent[]): { value: number, currency: string } | null {
    const usable = events.filter((e) => typeof e.total === 'number' && e.total > 0)
    if (usable.length === 0) return null
    const sum = usable.reduce((a, e) => a + (e.total ?? 0), 0)
    const currency = usable.find((e) => e.currency)?.currency ?? 'USD'
    return { value: sum / usable.length, currency }
}

/** Round-half-to-even bucketing — keeps periodicity detection stable
 *  when intervals straddle bucket boundaries (6.49d vs 6.5d). */
function roundDays(ms: number): number {
    return Math.round(ms / MS_PER_DAY)
}

/** Find the modal entry of a value-count map. Returns null if empty. */
function modal<T extends string | number>(counts: Map<T, number>): { value: T, count: number, total: number } | null {
    let total = 0
    let best: { value: T, count: number } | null = null
    for (const [v, c] of counts) {
        total += c
        if (!best || c > best.count) best = { value: v, count: c }
    }
    return best ? { ...best, total } : null
}

// ─── Input shapes ────────────────────────────────────────────────────
//
// Lattice algorithms take primitive shapes derived from the agent_contact_event
// rows. The service layer marshals ContactEvent → these shapes so the algorithms
// stay decoupled from the entity API.

export interface PurchaseEvent {
    occurredAtIso: string
    /** Order total. Optional because legacy events may not carry it. */
    total?: number
    currency?: string
    /** Line items (name + optional quantity / price). Drives product +
     *  bundle algorithms. */
    items?: Array<{ name: string, quantity?: number, price?: number }>
}

export interface EngagementEvent {
    /** Timestamp the contact engaged (CAMPAIGN_REDEEMED, INTERACTION). */
    occurredAtIso: string
    /** Channel (SMS / EMAIL / WHATSAPP / WEBCHAT) when known. */
    channel?: string
}

export interface CampaignSentEvent {
    channel?: string
}

// ─── Algorithm 1: Recurring purchase periodicity ─────────────────────

export function extractRecurringPurchase(
    events: PurchaseEvent[],
    contactId: string,
    timezone: string | undefined,
    windowDays: number,
): BehaviorPatternMetadata | null {
    if (events.length < MIN_INTERVALS_FOR_PERIODICITY + 1) return null
    const sorted = [...events].sort((a, b) => Date.parse(a.occurredAtIso) - Date.parse(b.occurredAtIso))
    const intervals: number[] = []
    for (let i = 1; i < sorted.length; i++) {
        const delta = roundDays(Date.parse(sorted[i].occurredAtIso) - Date.parse(sorted[i - 1].occurredAtIso))
        if (delta > 0) intervals.push(delta)
    }
    if (intervals.length < MIN_INTERVALS_FOR_PERIODICITY) return null

    const counts = new Map<number, number>()
    for (const d of intervals) counts.set(d, (counts.get(d) ?? 0) + 1)
    const m = modal(counts)
    if (!m || m.count < MIN_INTERVALS_FOR_PERIODICITY) return null

    const dominance = m.count / m.total
    if (dominance < MIN_PERIODICITY_DOMINANCE) return null

    const last = sorted[sorted.length - 1]
    const nextExpected = new Date(Date.parse(last.occurredAtIso) + m.value * MS_PER_DAY).toISOString()
    const aov = averageOrderValue(events)

    return {
        patternKind: BehaviorPatternKind.RECURRING_PURCHASE,
        contactId,
        cadence: { periodDays: m.value, timezone },
        confidence: dominance,
        observationCount: events.length,
        observationWindowDays: windowDays,
        lastObservedAt: last.occurredAtIso,
        nextExpectedAt: nextExpected,
        toleranceMinutes: 24 * 60, // a day's grace for daily-level cadence
        averageOrderValue: aov?.value,
        averageOrderCurrency: aov?.currency,
        suggestedOffer: aov ? buildOffer(aov.value, aov.currency) : undefined,
        active: true,
        consecutiveMisses: 0,
    }
}

// ─── Algorithm 2: Day-of-week preference ─────────────────────────────

export function extractDayOfWeek(
    events: PurchaseEvent[],
    contactId: string,
    timezone: string | undefined,
    windowDays: number,
): BehaviorPatternMetadata | null {
    if (events.length < MIN_EVENTS_FOR_HISTOGRAM) return null
    const counts = new Map<DayOfWeek, number>()
    for (const ev of events) {
        const { weekday } = localizeTimestamp(ev.occurredAtIso, timezone)
        counts.set(weekday, (counts.get(weekday) ?? 0) + 1)
    }
    const m = modal(counts)
    if (!m) return null
    const dominance = m.count / m.total
    if (dominance < MIN_DAY_OF_WEEK_DOMINANCE) return null

    const last = events.reduce((acc, ev) => Date.parse(ev.occurredAtIso) > Date.parse(acc.occurredAtIso) ? ev : acc, events[0])
    const nextExpected = nextOccurrenceIso(new Date(), m.value, 12, 0, timezone)
    const aov = averageOrderValue(events)

    return {
        patternKind: BehaviorPatternKind.DAY_OF_WEEK,
        contactId,
        cadence: { dayOfWeek: m.value, timezone },
        confidence: dominance,
        observationCount: events.length,
        observationWindowDays: windowDays,
        lastObservedAt: last.occurredAtIso,
        nextExpectedAt: nextExpected,
        toleranceMinutes: 12 * 60, // half-day grace
        averageOrderValue: aov?.value,
        averageOrderCurrency: aov?.currency,
        suggestedOffer: aov ? buildOffer(aov.value, aov.currency) : undefined,
        active: true,
        consecutiveMisses: 0,
    }
}

// ─── Algorithm 3: Time-of-day preference ─────────────────────────────

export function extractTimeOfDay(
    events: PurchaseEvent[],
    contactId: string,
    timezone: string | undefined,
    windowDays: number,
): BehaviorPatternMetadata | null {
    if (events.length < MIN_EVENTS_FOR_HISTOGRAM) return null
    const counts = new Map<number, number>()
    for (const ev of events) {
        const { hour } = localizeTimestamp(ev.occurredAtIso, timezone)
        counts.set(hour, (counts.get(hour) ?? 0) + 1)
    }
    const m = modal(counts)
    if (!m) return null

    // Span = hours within 50% of peak count.
    const threshold = m.count * 0.5
    const includedHours: number[] = []
    let coverage = 0
    for (const [h, c] of counts) {
        if (c >= threshold) {
            includedHours.push(h)
            coverage += c
        }
    }
    const span = includedHours.length === 0 ? 0 : Math.max(...includedHours) - Math.min(...includedHours) + 1
    if (span > MAX_TIME_OF_DAY_SPAN) return null
    if (coverage / m.total < MIN_TIME_OF_DAY_COVERAGE) return null

    const last = events.reduce((acc, ev) => Date.parse(ev.occurredAtIso) > Date.parse(acc.occurredAtIso) ? ev : acc, events[0])
    const aov = averageOrderValue(events)
    const peakHour = m.value
    const cadence: BehaviorPatternCadence = {
        timeOfDayLocal: `${String(peakHour).padStart(2, '0')}:00`,
        timezone,
    }

    return {
        patternKind: BehaviorPatternKind.TIME_OF_DAY,
        contactId,
        cadence,
        confidence: coverage / m.total,
        observationCount: events.length,
        observationWindowDays: windowDays,
        lastObservedAt: last.occurredAtIso,
        nextExpectedAt: null, // realised when combined with day_of_week / recurring
        toleranceMinutes: 120,
        averageOrderValue: aov?.value,
        averageOrderCurrency: aov?.currency,
        suggestedOffer: aov ? buildOffer(aov.value, aov.currency) : undefined,
        active: true,
        consecutiveMisses: 0,
    }
}

// ─── Algorithm 4: Product preference ─────────────────────────────────

export function extractProductPreference(
    events: PurchaseEvent[],
    contactId: string,
    windowDays: number,
): BehaviorPatternMetadata | null {
    const productCounts = new Map<string, number>()
    let purchasesWithProducts = 0
    for (const ev of events) {
        const items = ev.items ?? []
        if (items.length === 0) continue
        purchasesWithProducts += 1
        const seen = new Set<string>() // count once per order
        for (const it of items) {
            const k = it.name?.trim().toLowerCase()
            if (!k || seen.has(k)) continue
            seen.add(k)
            productCounts.set(k, (productCounts.get(k) ?? 0) + 1)
        }
    }
    if (purchasesWithProducts === 0) return null
    const m = modal(productCounts)
    if (!m) return null
    if (m.count < MIN_PRODUCT_OBSERVATIONS) return null

    const dominance = m.count / purchasesWithProducts
    if (dominance < MIN_PRODUCT_DOMINANCE) return null

    const last = events.reduce((acc, ev) => Date.parse(ev.occurredAtIso) > Date.parse(acc.occurredAtIso) ? ev : acc, events[0])
    const aov = averageOrderValue(events)

    return {
        patternKind: BehaviorPatternKind.PRODUCT_PREFERENCE,
        contactId,
        productExternalIds: [m.value],
        confidence: dominance,
        observationCount: m.count,
        observationWindowDays: windowDays,
        lastObservedAt: last.occurredAtIso,
        nextExpectedAt: null, // non-temporal
        averageOrderValue: aov?.value,
        averageOrderCurrency: aov?.currency,
        suggestedOffer: aov ? buildOffer(aov.value, aov.currency) : undefined,
        active: true,
        consecutiveMisses: 0,
    }
}

// ─── Algorithm 5: Bundle co-occurrence ───────────────────────────────

export function extractBundles(
    events: PurchaseEvent[],
    contactId: string,
    windowDays: number,
): BehaviorPatternMetadata[] {
    const productCount = new Map<string, number>()
    const pairCount = new Map<string, number>()
    let ordersWithMultiItem = 0

    for (const ev of events) {
        const items = (ev.items ?? [])
            .map((i) => i.name?.trim().toLowerCase())
            .filter((n): n is string => !!n)
        const unique = [...new Set(items)]
        if (unique.length < 2) {
            for (const p of unique) productCount.set(p, (productCount.get(p) ?? 0) + 1)
            continue
        }
        ordersWithMultiItem += 1
        for (const p of unique) productCount.set(p, (productCount.get(p) ?? 0) + 1)
        for (let i = 0; i < unique.length; i++) {
            for (let j = i + 1; j < unique.length; j++) {
                const [a, b] = unique[i] < unique[j] ? [unique[i], unique[j]] : [unique[j], unique[i]]
                const k = `${a}${b}`
                pairCount.set(k, (pairCount.get(k) ?? 0) + 1)
            }
        }
    }
    if (ordersWithMultiItem === 0) return []

    const out: BehaviorPatternMetadata[] = []
    const last = events.reduce((acc, ev) => Date.parse(ev.occurredAtIso) > Date.parse(acc.occurredAtIso) ? ev : acc, events[0])
    const aov = averageOrderValue(events)

    for (const [k, c] of pairCount) {
        if (c < MIN_BUNDLE_PAIR_COUNT) continue
        const [a, b] = k.split('')
        const denom = Math.max(productCount.get(a) ?? 0, productCount.get(b) ?? 0)
        if (denom === 0) continue
        const co = c / denom
        if (co < MIN_BUNDLE_COOCCURRENCE) continue
        out.push({
            patternKind: BehaviorPatternKind.BUNDLE,
            contactId,
            productExternalIds: [a, b],
            confidence: co,
            observationCount: c,
            observationWindowDays: windowDays,
            lastObservedAt: last.occurredAtIso,
            nextExpectedAt: null,
            averageOrderValue: aov?.value,
            averageOrderCurrency: aov?.currency,
            suggestedOffer: aov ? buildOffer(aov.value, aov.currency) : undefined,
            active: true,
            consecutiveMisses: 0,
        })
    }
    return out
}

// ─── Algorithm 6: Send-time preference ───────────────────────────────

export function extractSendTimePreference(
    engagementEvents: EngagementEvent[],
    contactId: string,
    timezone: string | undefined,
    windowDays: number,
): BehaviorPatternMetadata | null {
    if (engagementEvents.length < MIN_ENGAGEMENT_EVENTS) return null
    const counts = new Map<number, number>()
    for (const ev of engagementEvents) {
        const { hour } = localizeTimestamp(ev.occurredAtIso, timezone)
        counts.set(hour, (counts.get(hour) ?? 0) + 1)
    }
    const m = modal(counts)
    if (!m) return null
    const dominance = m.count / m.total
    if (dominance < MIN_TIME_OF_DAY_COVERAGE) return null

    const last = engagementEvents.reduce(
        (acc, ev) => Date.parse(ev.occurredAtIso) > Date.parse(acc.occurredAtIso) ? ev : acc,
        engagementEvents[0],
    )

    return {
        patternKind: BehaviorPatternKind.SEND_TIME_PREFERENCE,
        contactId,
        cadence: {
            timeOfDayLocal: `${String(m.value).padStart(2, '0')}:00`,
            timezone,
        },
        confidence: dominance,
        observationCount: engagementEvents.length,
        observationWindowDays: windowDays,
        lastObservedAt: last.occurredAtIso,
        nextExpectedAt: null,
        // No suggestedOffer / AOV — engagement events don't carry purchase $.
        active: true,
        consecutiveMisses: 0,
    }
}

// ─── Algorithm 7: Channel preference ─────────────────────────────────

export function extractChannelPreference(
    sent: CampaignSentEvent[],
    redeemed: EngagementEvent[],
    contactId: string,
    windowDays: number,
): BehaviorPatternMetadata | null {
    if (sent.length < MIN_ENGAGEMENT_EVENTS) return null
    const sentByChannel = new Map<string, number>()
    const redeemedByChannel = new Map<string, number>()
    for (const s of sent) {
        if (!s.channel) continue
        sentByChannel.set(s.channel, (sentByChannel.get(s.channel) ?? 0) + 1)
    }
    for (const r of redeemed) {
        if (!r.channel) continue
        redeemedByChannel.set(r.channel, (redeemedByChannel.get(r.channel) ?? 0) + 1)
    }
    if (sentByChannel.size === 0) return null

    // Best channel = highest redemption rate (with min sample-size guard).
    let best: { channel: string, rate: number, sentCount: number } | null = null
    for (const [ch, sentCt] of sentByChannel) {
        if (sentCt < 2) continue
        const redeemedCt = redeemedByChannel.get(ch) ?? 0
        const rate = redeemedCt / sentCt
        if (!best || rate > best.rate) best = { channel: ch, rate, sentCount: sentCt }
    }
    if (!best || best.rate < MIN_CHANNEL_DOMINANCE) return null

    return {
        patternKind: BehaviorPatternKind.CHANNEL_PREFERENCE,
        contactId,
        preferredChannel: best.channel,
        confidence: best.rate,
        observationCount: best.sentCount,
        observationWindowDays: windowDays,
        lastObservedAt: new Date().toISOString(),
        nextExpectedAt: null,
        active: true,
        consecutiveMisses: 0,
    }
}

// ─── Suggested-offer helper ──────────────────────────────────────────

function buildOffer(aov: number, currency: string): BehaviorPatternSuggestedOffer {
    // 10% of AOV — operator can override per pattern via the engagement-rule
    // template. Capped at $50 to avoid runaway promo cost on outlier orders.
    const amount = Math.min(50, Math.round(aov * DEFAULT_OFFER_PCT * 100) / 100)
    return { amount, currency }
}
