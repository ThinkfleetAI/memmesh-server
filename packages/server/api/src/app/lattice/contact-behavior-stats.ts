import {
    ClawdbotContactEvent,
    ContactBehaviorStats,
} from '@activepieces/shared'

/**
 * Aggregates a list of ContactEvents into the metrics surfaced on the
 * Lattice contact-detail "Memory Profile" card.
 *
 * Inputs the FULL event history (not just the recentEvents slice in
 * the bundle) — caller passes the broader query. Cost is O(events)
 * with a single pass; safe to compute for contacts with thousands of
 * events.
 *
 * Order detection: an event is treated as an "order" when eventType
 * matches one of the common order/purchase/delivery/payment prefixes.
 * Amount extraction probes eventData.amount → .total → .spendAmount →
 * .value in that order.
 */

const ORDER_TYPE_RE = /^(order|purchase|payment|delivery|checkout|transaction)/i

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function extractAmount(eventData: unknown): number | null {
    if (!eventData || typeof eventData !== 'object') return null
    const d = eventData as Record<string, unknown>
    const candidates = ['amount', 'total', 'spendAmount', 'value', 'orderAmount']
    for (const k of candidates) {
        const v = d[k]
        if (typeof v === 'number' && !isNaN(v) && v > 0) return v
        if (typeof v === 'string') {
            const n = Number(v)
            if (!isNaN(n) && n > 0) return n
        }
    }
    return null
}

function extractCurrency(eventData: unknown): string | null {
    if (!eventData || typeof eventData !== 'object') return null
    const d = eventData as Record<string, unknown>
    if (typeof d.currency === 'string' && d.currency.length === 3) return d.currency.toUpperCase()
    if (typeof d.spendCurrency === 'string' && d.spendCurrency.length === 3) return d.spendCurrency.toUpperCase()
    return null
}

function frequencyLabel(avgDaysBetween: number | null): string | null {
    if (avgDaysBetween == null) return null
    if (avgDaysBetween <= 9) return 'weekly'
    if (avgDaysBetween <= 16) return 'bi-weekly'
    if (avgDaysBetween <= 35) return 'monthly'
    if (avgDaysBetween <= 100) return 'quarterly'
    return 'occasional'
}

export function computeContactBehaviorStats(params: {
    events: ClawdbotContactEvent[]
    patternCount: number
}): ContactBehaviorStats {
    const events = params.events
    if (events.length === 0) {
        return {
            totalEvents: 0,
            totalOrders: 0,
            avgOrderValue: null,
            lifetimeValue: 0,
            currency: 'USD',
            daysSinceLastEvent: null,
            daysSinceLastOrder: null,
            firstSeenAt: null,
            lastSeenAt: null,
            usualWeekday: null,
            frequencyLabel: null,
            avgDaysBetweenOrders: null,
            activeChannels: [],
            patternCount: params.patternCount,
        }
    }

    const channels = new Set<string>()
    const orderTimestamps: number[] = []
    const orderAmounts: number[] = []
    const weekdayCounts: Record<number, number> = {}
    let resolvedCurrency: string | null = null
    let firstMs = Number.POSITIVE_INFINITY
    let lastMs = Number.NEGATIVE_INFINITY
    let totalOrders = 0
    let lifetimeValue = 0

    for (const e of events) {
        const ts = Date.parse(e.occurredAt)
        if (!Number.isNaN(ts)) {
            if (ts < firstMs) firstMs = ts
            if (ts > lastMs) lastMs = ts
        }
        if (e.source) channels.add(e.source)

        const isOrder = ORDER_TYPE_RE.test(e.eventType)
        if (isOrder) {
            totalOrders += 1
            if (!Number.isNaN(ts)) {
                orderTimestamps.push(ts)
                const dow = new Date(ts).getDay()
                weekdayCounts[dow] = (weekdayCounts[dow] ?? 0) + 1
            }
            const amount = extractAmount(e.eventData)
            if (amount != null) {
                orderAmounts.push(amount)
                lifetimeValue += amount
            }
            if (!resolvedCurrency) {
                resolvedCurrency = extractCurrency(e.eventData)
            }
        }
    }

    // Avg time between orders — sort timestamps + take consecutive deltas.
    let avgDaysBetweenOrders: number | null = null
    if (orderTimestamps.length >= 2) {
        orderTimestamps.sort((a, b) => a - b)
        let totalGap = 0
        for (let i = 1; i < orderTimestamps.length; i++) {
            totalGap += orderTimestamps[i] - orderTimestamps[i - 1]
        }
        const avgMs = totalGap / (orderTimestamps.length - 1)
        avgDaysBetweenOrders = Math.round((avgMs / 86_400_000) * 10) / 10
    }

    let usualWeekday: string | null = null
    if (Object.keys(weekdayCounts).length > 0) {
        const [modalDow] = Object.entries(weekdayCounts).sort((a, b) => b[1] - a[1])[0]
        usualWeekday = WEEKDAYS[Number(modalDow)] ?? null
    }

    const avgOrderValue = orderAmounts.length > 0
        ? Math.round((orderAmounts.reduce((a, b) => a + b, 0) / orderAmounts.length) * 100) / 100
        : null
    const lifetimeValueRounded = Math.round(lifetimeValue * 100) / 100

    const now = Date.now()
    const daysSinceLastEvent = Number.isFinite(lastMs)
        ? Math.floor((now - lastMs) / 86_400_000)
        : null
    const lastOrderMs = orderTimestamps.length > 0 ? orderTimestamps[orderTimestamps.length - 1] : null
    const daysSinceLastOrder = lastOrderMs != null
        ? Math.floor((now - lastOrderMs) / 86_400_000)
        : null

    return {
        totalEvents: events.length,
        totalOrders,
        avgOrderValue,
        lifetimeValue: lifetimeValueRounded,
        currency: resolvedCurrency ?? 'USD',
        daysSinceLastEvent,
        daysSinceLastOrder,
        firstSeenAt: Number.isFinite(firstMs) ? new Date(firstMs).toISOString() : null,
        lastSeenAt: Number.isFinite(lastMs) ? new Date(lastMs).toISOString() : null,
        usualWeekday,
        frequencyLabel: frequencyLabel(avgDaysBetweenOrders),
        avgDaysBetweenOrders,
        activeChannels: Array.from(channels).sort(),
        patternCount: params.patternCount,
    }
}
