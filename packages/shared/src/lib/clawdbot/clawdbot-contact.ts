import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { EventCondition } from './clawdbot-event-condition'

export enum ContactSegment {
    NEW = 'new',
    LOYAL = 'loyal',
    AT_RISK = 'at-risk',
    LAPSED = 'lapsed',
}

export const ClawdbotContact = Type.Object({
    ...BaseModelSchema,
    chatbotId: ApId,
    projectId: ApId,
    name: Type.String(),
    phone: Nullable(Type.String()),
    email: Nullable(Type.String()),
    relationship: Nullable(Type.String()),
    isEmergency: Type.Boolean(),
    priority: Type.Number(),
    notes: Nullable(Type.String()),
    metadata: Nullable(Type.Unknown()),
    externalIds: Nullable(Type.Unknown()),
    tags: Type.Array(Type.String()),
    segment: Nullable(Type.String()),
    lifetimeValue: Nullable(Type.Number()),
    lastInteractionAt: Nullable(Type.String()),
    chatIdentityId: Nullable(Type.String()),
    /** Birthday — month/day matter, year is optional for cake-day
     *  events. Stored as ISO date `YYYY-MM-DD`. Used by the daily
     *  birthday worker to fire BIRTHDAY_TODAY contact events that
     *  engagement rules pick up. */
    birthday: Nullable(Type.String()),
    /** When this contact became a customer (first transaction / signup).
     *  Same `YYYY-MM-DD` shape. Anniversary worker fires
     *  ANNIVERSARY_TODAY when month+day match today. */
    customerSince: Nullable(Type.String()),
})
export type ClawdbotContact = Static<typeof ClawdbotContact>

export const CreateContactRequest = Type.Object({
    name: Type.String({ minLength: 1 }),
    phone: Type.Optional(Type.String()),
    email: Type.Optional(Type.String()),
    relationship: Type.Optional(Type.String()),
    isEmergency: Type.Optional(Type.Boolean()),
    priority: Type.Optional(Type.Number({ minimum: 0 })),
    notes: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Unknown()),
    externalIds: Type.Optional(Type.Unknown()),
    tags: Type.Optional(Type.Array(Type.String())),
    segment: Type.Optional(Type.Enum(ContactSegment)),
    lifetimeValue: Type.Optional(Type.Number()),
    chatIdentityId: Type.Optional(Type.String()),
    birthday: Type.Optional(Nullable(Type.String())),
    customerSince: Type.Optional(Nullable(Type.String())),
})
export type CreateContactRequest = Static<typeof CreateContactRequest>

export const UpdateContactRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1 }),
    phone: Nullable(Type.String()),
    email: Nullable(Type.String()),
    relationship: Nullable(Type.String()),
    isEmergency: Type.Boolean(),
    priority: Type.Number({ minimum: 0 }),
    notes: Nullable(Type.String()),
    metadata: Type.Unknown(),
    externalIds: Type.Unknown(),
    tags: Type.Array(Type.String()),
    segment: Type.String(),
    lifetimeValue: Type.Number(),
    chatIdentityId: Type.String(),
    lastInteractionAt: Type.String(),
    birthday: Nullable(Type.String()),
    customerSince: Nullable(Type.String()),
}))
export type UpdateContactRequest = Static<typeof UpdateContactRequest>

export const ListContactsByFilterRequest = Type.Object({
    tags: Type.Optional(Type.Array(Type.String())),
    segments: Type.Optional(Type.Array(Type.Enum(ContactSegment))),
    minLifetimeValue: Type.Optional(Type.Number()),
    maxLifetimeValue: Type.Optional(Type.Number()),
    lastInteractionBeforeDays: Type.Optional(Type.Number({ minimum: 1 })),
    /**
     * Exclude contacts that have any event of the given type within the last
     * N days. Multiple entries are AND'd. Implemented as NOT EXISTS scoped by
     * the contact's projectId.
     */
    eventAbsence: Type.Optional(Type.Array(Type.Object({
        eventType: Type.String(),
        withinDays: Type.Number({ minimum: 1, maximum: 3650 }),
    }))),
    /**
     * Rich event-condition filters. Supersedes `eventAbsence` (kept for back-compat).
     */
    eventConditions: Type.Optional(Type.Array(EventCondition)),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
    offset: Type.Optional(Type.Number({ minimum: 0 })),
})
export type ListContactsByFilterRequest = Static<typeof ListContactsByFilterRequest>

// ─── Contact Lookup + Profile (Memory Foundation) ────────────────────

/**
 * Lookup request — find a contact by any identifier, scoped to a project.
 * At least one of phone/email/externalId must be provided.
 */
export const LookupContactRequest = Type.Object({
    phone: Type.Optional(Type.String()),
    email: Type.Optional(Type.String()),
    externalId: Type.Optional(Type.Object({
        systemKey: Type.String({ minLength: 1 }),
        value: Type.String({ minLength: 1 }),
    })),
    /**
     * If true and no contact matches, auto-create one. Requires chatbotId.
     * The new contact will get an auto-provisioned chatIdentityId so
     * memories can attach immediately.
     */
    autoCreate: Type.Optional(Type.Boolean()),
    chatbotId: Type.Optional(Type.String()),
    defaults: Type.Optional(Type.Object({
        name: Type.Optional(Type.String()),
        tags: Type.Optional(Type.Array(Type.String())),
        segment: Type.Optional(Type.Enum(ContactSegment)),
    })),
})
export type LookupContactRequest = Static<typeof LookupContactRequest>

/**
 * Lightweight contact event shape used inside ContactProfile — we don't
 * need to import ClawdbotContactEvent here to keep the dependency graph
 * simple. Fields must match the actual event entity.
 */
const ClawdbotContactEventRef = Type.Object({
    id: Type.String(),
    eventType: Type.String(),
    title: Type.String(),
    description: Nullable(Type.String()),
    occurredAt: Type.String(),
    eventData: Nullable(Type.Unknown()),
})

/**
 * Structured profile projection. This is the canonical shape consumed
 * by internal prompt rendering, the REST endpoint, MCP tools, and
 * external systems. All personalization data flows through here.
 */
export const ContactProfile = Type.Object({
    contact: ClawdbotContact,
    chatIdentityId: Nullable(Type.String()),
    /** Structured preferences extracted from events and conversations. */
    preferences: Type.Record(
        Type.String(),
        Type.Array(Type.Object({
            value: Type.String(),
            confidence: Type.Number(),
            importance: Type.Number(),
        })),
    ),
    /** High-signal facts (importance >= 6) as free-text memory items. */
    facts: Type.Array(Type.Object({
        content: Type.String(),
        importance: Type.Number(),
        confidence: Type.Number(),
        source: Nullable(Type.String()),
        category: Nullable(Type.String()),
    })),
    /** Computed behavioral patterns from contact events. */
    patterns: Type.Object({
        totalOrders: Type.Number(),
        avgOrderValue: Nullable(Type.Number()),
        lastOrderAt: Nullable(Type.String()),
        daysSinceLastOrder: Nullable(Type.Number()),
        orderFrequencyLabel: Nullable(Type.String()),
        typicalDayOfWeek: Nullable(Type.String()),
        topItems: Type.Array(Type.String()),
        lastPromotionRedeemed: Nullable(Type.String()),
    }),
    /** The most recent N events, already sorted DESC by occurredAt. */
    recentEvents: Type.Array(ClawdbotContactEventRef),
    /** Raw memory items for semantic-search fallback / UI display. */
    rawMemories: Type.Array(Type.Object({
        id: Type.String(),
        type: Type.String(),
        content: Type.String(),
        category: Nullable(Type.String()),
        importance: Type.Number(),
        confidence: Type.Number(),
        source: Nullable(Type.String()),
        scope: Type.String(),
        status: Type.String(),
        created: Type.String(),
    })),
})
export type ContactProfile = Static<typeof ContactProfile>
