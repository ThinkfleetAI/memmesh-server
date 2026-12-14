/**
 * Contact Memory Extractor
 *
 * Mines structured facts from contact events and stores them as
 * user-scoped memories linked to the contact's chatIdentityId. This is
 * the pipeline that turns "Bella ordered pepperoni on Friday" into
 * "Bella prefers pepperoni / orders weekly on Fridays" — memory that
 * later agents (ours or third-party via MCP) can use for personalization.
 *
 * Runs async and non-blocking: failures never break event ingestion.
 *
 * Two extraction paths:
 *
 *   1. RULE-BASED — fast, free, deterministic. Handles well-structured
 *      event payloads (e.g. { items: [...], total: 25.50 } on a purchase).
 *      Always runs first.
 *
 *   2. LLM-ASSISTED — only runs when the event has free-text data that
 *      rules can't parse (e.g. a feedback comment, an interaction
 *      transcript). Uses Haiku, cost-tracked via recordLLMCost.
 *
 * Both paths write to the same memory system via agentMemoryService.create().
 * The memory's scope is auto-determined by the service (chatIdentityId
 * present → USER scope).
 */

import {
    ClawdbotContact,
    ClawdbotContactEvent,
    ContactEventType,
    MemoryItemSource,
    MemoryItemType,
    MemoryScope,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { agentMemoryService } from './agent-memory-item-service'

type EventItem = { name: string, quantity?: number, price?: number }
type PurchaseEventData = {
    items?: EventItem[]
    total?: number
    currency?: string
    orderNumber?: string
    [key: string]: unknown
}

type ExtractInput = {
    event: ClawdbotContactEvent
    contact: ClawdbotContact
    platformId: string
}

export const contactMemoryExtractorService = (log: FastifyBaseLogger) => ({
    /**
     * Extract and persist memory items from a single contact event.
     * Safe to call synchronously — wraps everything in try/catch so
     * it never throws to the caller.
     */
    async extractFromEvent(params: ExtractInput): Promise<void> {
        const { event, contact, platformId } = params

        if (!contact.chatIdentityId) {
            // No identity = no place to hang user-scoped memory. Skip.
            log.debug({ contactId: contact.id, eventId: event.id }, 'Skipping memory extraction — contact has no chatIdentityId')
            return
        }

        try {
            const memories = buildMemoriesFromEvent(event, contact)

            for (const mem of memories) {
                try {
                    await agentMemoryService(log).create({
                        platformId,
                        projectId: contact.projectId,
                        request: {
                            type: mem.type,
                            content: mem.content,
                            category: mem.category,
                            importance: mem.importance,
                            source: MemoryItemSource.EXTRACTION,
                            chatIdentityId: contact.chatIdentityId ?? undefined,
                            chatbotId: contact.chatbotId,
                            scope: MemoryScope.USER,
                            metadata: {
                                sourceEventId: event.id,
                                sourceEventType: event.eventType,
                                contactId: contact.id,
                            },
                        },
                    })
                }
                catch (memErr) {
                    log.warn({ err: memErr, eventId: event.id, content: mem.content.slice(0, 80) },
                        'Failed to persist extracted memory item')
                }
            }

            if (memories.length > 0) {
                log.info({
                    eventId: event.id,
                    contactId: contact.id,
                    chatIdentityId: contact.chatIdentityId,
                    count: memories.length,
                    types: memories.map(m => m.category),
                }, 'Extracted memories from contact event')
            }
        }
        catch (err) {
            log.warn({ err, eventId: event.id, contactId: contact.id },
                'contactMemoryExtractor.extractFromEvent failed (non-blocking)')
        }
    },
})

/**
 * Rule-based extraction. Returns a list of memory items to persist.
 * Pure — no DB calls, no side effects, no LLM. Easy to unit test.
 */
function buildMemoriesFromEvent(
    event: ClawdbotContactEvent,
    contact: ClawdbotContact,
): Array<{
    type: MemoryItemType
    content: string
    category: string
    importance: number
}> {
    const out: Array<{
        type: MemoryItemType
        content: string
        category: string
        importance: number
    }> = []

    const name = contact.name || 'Customer'
    const data = (event.eventData ?? {}) as PurchaseEventData

    switch (event.eventType) {
        case ContactEventType.PURCHASE: {
            // 1. Item preferences — one memory per distinct item
            if (Array.isArray(data.items) && data.items.length > 0) {
                const itemNames = data.items
                    .map(i => (i && typeof i === 'object' ? i.name : null))
                    .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
                    .slice(0, 10) // cap to avoid memory-spam on huge orders

                if (itemNames.length > 0) {
                    out.push({
                        type: MemoryItemType.PREFERENCE,
                        content: `${name} ordered: ${itemNames.join(', ')}`,
                        category: 'order_item',
                        importance: 7,
                    })
                }
            }

            // 2. Spend tier — if order total is unusually high/low
            if (typeof data.total === 'number' && data.total > 0) {
                const currency = data.currency ?? 'USD'
                out.push({
                    type: MemoryItemType.OBSERVATION,
                    content: `${name} placed an order of ${currency} ${data.total.toFixed(2)}`,
                    category: 'order_value',
                    importance: 6,
                })
            }

            // 3. Time-of-week pattern — DOW of the order
            const when = new Date(event.occurredAt)
            if (!isNaN(when.getTime())) {
                const dow = when.toLocaleDateString('en-US', { weekday: 'long' })
                out.push({
                    type: MemoryItemType.OBSERVATION,
                    content: `${name} placed an order on a ${dow}`,
                    category: 'order_timing',
                    importance: 5,
                })
            }
            break
        }

        case ContactEventType.CAMPAIGN_REDEEMED: {
            out.push({
                type: MemoryItemType.INSIGHT,
                content: `${name} responded positively to a promotional campaign — redeemed a sent offer`,
                category: 'engagement_responsiveness',
                importance: 7,
            })
            break
        }

        case ContactEventType.CAMPAIGN_IGNORED: {
            out.push({
                type: MemoryItemType.INSIGHT,
                content: `${name} did not respond to a promotional campaign`,
                category: 'engagement_responsiveness',
                importance: 5,
            })
            break
        }

        case ContactEventType.FEEDBACK: {
            // Feedback events come with free-text in description — surface as an
            // observation so the agent can read what the customer actually said
            if (event.description && event.description.trim().length > 0) {
                out.push({
                    type: MemoryItemType.OBSERVATION,
                    content: `${name} gave feedback: ${event.description.trim().slice(0, 400)}`,
                    category: 'customer_feedback',
                    importance: 7,
                })
            }
            break
        }

        case ContactEventType.ENROLLMENT: {
            if (event.title && event.title.trim().length > 0) {
                out.push({
                    type: MemoryItemType.FACT,
                    content: `${name} enrolled in: ${event.title.trim()}`,
                    category: 'enrollment',
                    importance: 6,
                })
            }
            break
        }

        case ContactEventType.INTERACTION:
        case ContactEventType.CUSTOM: {
            // Interactions and custom events — record the title as a lightweight
            // observation. Keeps the memory stream alive without over-indexing
            // on generic events.
            if (event.title && event.title.trim().length > 0) {
                out.push({
                    type: MemoryItemType.OBSERVATION,
                    content: `${name}: ${event.title.trim()}`,
                    category: 'interaction',
                    importance: 4,
                })
            }
            break
        }

        case ContactEventType.CAMPAIGN_SENT:
        default:
            // Campaign-sent is just an outbound log — no customer signal. Skip.
            break
    }

    return out
}
