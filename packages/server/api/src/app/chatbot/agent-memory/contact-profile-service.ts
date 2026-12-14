/**
 * Contact Profile Projection
 *
 * Builds the canonical ContactProfile shape from:
 *   - clawdbot_contact (identity + base fields)
 *   - clawdbot_contact_event (recent events + aggregates for patterns)
 *   - clawdbot_memory_item (user-scoped memories for preferences/facts)
 *
 * This is the single source of truth that everything personalization-related
 * reads from: REST endpoint, MCP tools, engagement rule template renderer,
 * frontend contact detail page, third-party AI integrations.
 *
 * Pure projection — no writes. Safe to call liberally.
 */

import {
    ClawdbotContactEvent,
    ClawdbotMemoryItem,
    ContactEventType,
    ContactProfile,
    MemoryScope,
    MemoryStatus,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { AgentContactEntity } from '../agent-contact/agent-contact-entity'
import { AgentContactEventEntity } from '../agent-contact/agent-contact-event-entity'
import { AgentMemoryItemEntity } from './agent-memory-item-entity'

const contactRepo = repoFactory(AgentContactEntity)
const contactEventRepo = repoFactory(AgentContactEventEntity)
const memoryRepo = repoFactory(AgentMemoryItemEntity)

const RECENT_EVENTS_LIMIT = 20
const MAX_MEMORY_ITEMS = 100
const MAX_PROJECT_MEMORY_ITEMS = 200
const FACTS_MIN_IMPORTANCE = 6

export const contactProfileService = (log: FastifyBaseLogger) => ({
    /**
     * Build the full profile for a contact. Returns null if contact not found.
     */
    async getByContactId(params: {
        projectId: string
        contactId: string
    }): Promise<ContactProfile | null> {
        const contact = await contactRepo().findOneBy({
            id: params.contactId,
            projectId: params.projectId,
        })
        if (!contact) return null

        return this.buildFromContact(contact as any)
    },

    /**
     * Build the profile for any identifier (phone/email/externalId).
     * Returns null if no matching contact.
     */
    async getByIdentifier(params: {
        projectId: string
        phone?: string
        email?: string
        externalId?: { systemKey: string, value: string }
    }): Promise<ContactProfile | null> {
        // Avoid a circular import — resolve lazily
        const { agentContactService } = await import('../agent-contact/agent-contact-service')
        const contact = await agentContactService(log).findByIdentifier(params)
        if (!contact) return null
        return this.buildFromContact(contact as any)
    },

    /**
     * Load project-scoped memories once per engagement run (or any other
     * caller that needs brand-level context shared across many contacts).
     * Returns CONFIRMED items only, ordered by importance DESC then created DESC,
     * capped at MAX_PROJECT_MEMORY_ITEMS to bound payload size.
     */
    async loadProjectMemory(projectId: string): Promise<ClawdbotMemoryItem[]> {
        return memoryRepo().find({
            where: {
                projectId,
                scope: MemoryScope.PROJECT,
                status: MemoryStatus.CONFIRMED,
            },
            order: { importance: 'DESC', created: 'DESC' },
            take: MAX_PROJECT_MEMORY_ITEMS,
        }) as unknown as Promise<ClawdbotMemoryItem[]>
    },

    /**
     * Internal: build the profile from an already-loaded contact row.
     */
    async buildFromContact(contact: {
        id: string
        projectId: string
        chatbotId: string
        name: string
        phone: string | null
        email: string | null
        chatIdentityId: string | null
        [key: string]: unknown
    }): Promise<ContactProfile> {
        const [events, memories] = await Promise.all([
            loadRecentEvents(contact.id),
            contact.chatIdentityId ? loadMemories(contact.projectId, contact.chatIdentityId) : Promise.resolve([]),
        ])

        const preferences = projectPreferences(memories)
        const facts = projectFacts(memories)
        const patterns = computePatterns(events)
        const rawMemories = memories.slice(0, MAX_MEMORY_ITEMS).map(toRawMemoryRef)

        return {
            contact: contact as any,
            chatIdentityId: contact.chatIdentityId,
            preferences,
            facts,
            patterns,
            recentEvents: events.slice(0, RECENT_EVENTS_LIMIT).map(toEventRef),
            rawMemories,
        }
    },
})

// ─── Loaders ────────────────────────────────────────────────────────

async function loadRecentEvents(contactId: string): Promise<ClawdbotContactEvent[]> {
    return contactEventRepo().find({
        where: { contactId },
        order: { occurredAt: 'DESC' },
        take: 200, // wide enough to compute accurate patterns; we only surface RECENT_EVENTS_LIMIT
    }) as unknown as Promise<ClawdbotContactEvent[]>
}

async function loadMemories(projectId: string, chatIdentityId: string): Promise<ClawdbotMemoryItem[]> {
    return memoryRepo().find({
        where: {
            projectId,
            chatIdentityId,
            scope: MemoryScope.USER,
            status: MemoryStatus.CONFIRMED,
        },
        order: { importance: 'DESC', created: 'DESC' },
        take: MAX_MEMORY_ITEMS,
    }) as unknown as Promise<ClawdbotMemoryItem[]>
}

// ─── Projections ────────────────────────────────────────────────────

/**
 * Group memory items by category into a preferences map. Only includes
 * items whose category matches a known preference bucket.
 */
function projectPreferences(memories: ClawdbotMemoryItem[]): ContactProfile['preferences'] {
    const out: ContactProfile['preferences'] = {}

    for (const mem of memories) {
        const category = mem.category ?? ''
        if (!category) continue
        // Only surface item-preference-style categories. Facts go to the facts array.
        if (!PREFERENCE_CATEGORIES.has(category)) continue

        const bucket = (out[category] ??= [])
        bucket.push({
            value: mem.content,
            confidence: mem.confidence ?? 1.0,
            importance: mem.importance ?? 5,
        })
    }

    // Sort each bucket by importance DESC then confidence DESC
    for (const key of Object.keys(out)) {
        out[key].sort((a, b) =>
            (b.importance - a.importance) || (b.confidence - a.confidence),
        )
    }

    return out
}

const PREFERENCE_CATEGORIES = new Set([
    'order_item',
    'food_preference',
    'communication_style',
    'channel_preference',
    'dietary_restriction',
    'favorite_store',
    'favorite_brand',
    'preferred_time',
])

/**
 * High-importance free-text facts that don't fit a structured bucket.
 * These are what agents read for "what do I know about Bella?" style prompts.
 */
function projectFacts(memories: ClawdbotMemoryItem[]): ContactProfile['facts'] {
    return memories
        .filter(m => (m.importance ?? 0) >= FACTS_MIN_IMPORTANCE)
        .filter(m => !PREFERENCE_CATEGORIES.has(m.category ?? ''))
        .slice(0, 30)
        .map(m => ({
            content: m.content,
            importance: m.importance ?? 5,
            confidence: m.confidence ?? 1.0,
            source: m.source ?? null,
            category: m.category ?? null,
        }))
}

/**
 * Compute behavioral patterns from the event stream. All derivations
 * happen here — the calling code should treat these as read-only snapshots.
 */
function computePatterns(events: ClawdbotContactEvent[]): ContactProfile['patterns'] {
    const purchases = events.filter(e => e.eventType === ContactEventType.PURCHASE)
    const redemptions = events.filter(e => e.eventType === ContactEventType.CAMPAIGN_REDEEMED)

    const totalOrders = purchases.length

    // Avg order value
    const valuedOrders = purchases
        .map(e => (e.eventData as any)?.total)
        .filter((v: unknown): v is number => typeof v === 'number' && v > 0)
    const avgOrderValue = valuedOrders.length > 0
        ? valuedOrders.reduce((a: number, b: number) => a + b, 0) / valuedOrders.length
        : null

    // Last order timing
    const lastOrder = purchases[0] // already sorted DESC
    const lastOrderAt = lastOrder ? lastOrder.occurredAt : null
    const daysSinceLastOrder = lastOrderAt
        ? Math.floor((Date.now() - new Date(lastOrderAt).getTime()) / (1000 * 60 * 60 * 24))
        : null

    // Day-of-week frequency → most common
    let typicalDayOfWeek: string | null = null
    if (purchases.length >= 3) {
        const dowCounts: Record<string, number> = {}
        for (const p of purchases) {
            const d = new Date(p.occurredAt)
            if (isNaN(d.getTime())) continue
            const dow = d.toLocaleDateString('en-US', { weekday: 'long' })
            dowCounts[dow] = (dowCounts[dow] ?? 0) + 1
        }
        const sorted = Object.entries(dowCounts).sort((a, b) => b[1] - a[1])
        // Only declare a "typical" day if it accounts for >= 40% of orders
        if (sorted.length > 0 && sorted[0][1] / purchases.length >= 0.4) {
            typicalDayOfWeek = sorted[0][0]
        }
    }

    // Order cadence label — heuristic from average gap between purchases
    let orderFrequencyLabel: string | null = null
    if (purchases.length >= 3) {
        const sortedTs = purchases
            .map(p => new Date(p.occurredAt).getTime())
            .filter(t => !isNaN(t))
            .sort((a, b) => a - b)
        if (sortedTs.length >= 2) {
            const gaps: number[] = []
            for (let i = 1; i < sortedTs.length; i++) {
                gaps.push(sortedTs[i] - sortedTs[i - 1])
            }
            const avgGapDays = (gaps.reduce((a, b) => a + b, 0) / gaps.length) / (1000 * 60 * 60 * 24)
            if (avgGapDays <= 2.5) orderFrequencyLabel = 'daily'
            else if (avgGapDays <= 10) orderFrequencyLabel = 'weekly'
            else if (avgGapDays <= 20) orderFrequencyLabel = 'bi-weekly'
            else if (avgGapDays <= 40) orderFrequencyLabel = 'monthly'
            else orderFrequencyLabel = 'occasional'
        }
    }

    // Top items — count frequency across all purchase line items
    const itemCounts: Record<string, number> = {}
    for (const p of purchases) {
        const items = (p.eventData as any)?.items
        if (!Array.isArray(items)) continue
        for (const it of items) {
            if (it && typeof it === 'object' && typeof it.name === 'string') {
                itemCounts[it.name] = (itemCounts[it.name] ?? 0) + 1
            }
        }
    }
    const topItems = Object.entries(itemCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name]) => name)

    // Last redeemed promotion code (if event_data carries promoCode)
    let lastPromotionRedeemed: string | null = null
    if (redemptions.length > 0) {
        const promo = (redemptions[0].eventData as any)?.promoCode
        if (typeof promo === 'string') lastPromotionRedeemed = promo
    }

    return {
        totalOrders,
        avgOrderValue: avgOrderValue !== null ? Number(avgOrderValue.toFixed(2)) : null,
        lastOrderAt,
        daysSinceLastOrder,
        orderFrequencyLabel,
        typicalDayOfWeek,
        topItems,
        lastPromotionRedeemed,
    }
}

// ─── Shape helpers ──────────────────────────────────────────────────

function toEventRef(e: ClawdbotContactEvent): ContactProfile['recentEvents'][number] {
    return {
        id: e.id,
        eventType: e.eventType,
        title: e.title,
        description: e.description ?? null,
        occurredAt: e.occurredAt,
        eventData: e.eventData ?? null,
    }
}

function toRawMemoryRef(m: ClawdbotMemoryItem): ContactProfile['rawMemories'][number] {
    return {
        id: m.id,
        type: m.type,
        content: m.content,
        category: m.category ?? null,
        importance: m.importance ?? 5,
        confidence: m.confidence ?? 1.0,
        source: m.source ?? null,
        scope: (m as any).scope ?? 'user',
        status: (m as any).status ?? 'confirmed',
        created: m.created,
    }
}
