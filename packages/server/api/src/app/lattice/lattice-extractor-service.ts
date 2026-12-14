import {
    ActivepiecesError,
    apId,
    BehaviorPatternKind,
    BehaviorPatternMetadata,
    ClawdbotContact,
    ClawdbotContactEvent,
    ClawdbotMemoryItem,
    ContactEventType,
    ErrorCode,
    ExtractPatternsRequest,
    ExtractPatternsResponse,
    MemoryImpact,
    MemoryItemSource,
    MemoryItemType,
    MemoryScope,
    MemoryStatus,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { agentContactService } from '../chatbot/agent-contact/agent-contact-service'
import { agentContactEventService } from '../chatbot/agent-contact/agent-contact-event-service'
import { AgentMemoryItemEntity } from '../chatbot/agent-memory/agent-memory-item-entity'
import { repoFactory } from '../core/db/repo-factory'
import { databaseConnection } from '../database/database-connection'
import { projectService } from '../project/project-service'
import { latticeConfigService } from './lattice-config-service'
import {
    extractDurationSeconds,
    patternsExtractedTotal,
    patternsSupersededTotal,
} from './lattice-metrics'
import {
    CampaignSentEvent,
    EngagementEvent,
    extractBundles,
    extractChannelPreference,
    extractDayOfWeek,
    extractProductPreference,
    extractRecurringPurchase,
    extractSendTimePreference,
    extractTimeOfDay,
    PurchaseEvent,
} from './lattice-extractor-algorithms'

const memoryRepo = repoFactory(AgentMemoryItemEntity)

const DEFAULT_WINDOW_DAYS = 90
/** Per-contact cap on PURCHASE events fetched per extraction run. The
 *  algorithms saturate well before this — pulling more is just IO. */
const MAX_EVENTS_PER_CONTACT = 500

/**
 * Lattice — pattern extraction orchestrator.
 *
 * For a given contact (or every contact in a project), pulls the relevant
 * event slice, runs all seven detection algorithms, supersedes stale
 * pattern records, and persists the new ones as memory items
 * (type='behavior_pattern'). Each new pattern carries:
 *   - the pattern-kind-specific shape on `metadata`
 *   - a human-readable description on `content` (for engagement-rule
 *     templates that prefer prose to structured fields)
 *   - $-at-risk pre-baked in `metadata.suggestedOffer` /
 *     `metadata.averageOrderValue` so the monitor doesn't have to
 *     recompute on every break.
 *
 * Persistence uses the memory-item repo directly rather than the higher-
 * level agentMemoryService.create() — patterns are structured records
 * that don't need an embedding (the Rust super-memory crate in PR 4
 * indexes them via the metadata JSONB path) so we save the embedding-
 * generation cost.
 */
export const latticeExtractorService = (log: FastifyBaseLogger) => ({
    async run(params: {
        projectId: string
        request: ExtractPatternsRequest
    }): Promise<ExtractPatternsResponse> {
        const startedAt = Date.now()
        const windowDays = params.request.windowDays ?? DEFAULT_WINDOW_DAYS
        const platformId = await projectService.getPlatformId(params.projectId)

        const contacts: ClawdbotContact[] = params.request.contactId
            ? [await loadOrThrow(log, params.request.contactId)]
            : await agentContactService(log).listByProject(params.projectId)

        let patternsExtracted = 0
        let patternsSuperseded = 0

        for (const contact of contacts) {
            try {
                const result = await extractForContact({
                    log,
                    platformId,
                    projectId: params.projectId,
                    contact,
                    windowDays,
                })
                patternsExtracted += result.created
                patternsSuperseded += result.superseded
            }
            catch (err) {
                log.warn({
                    err: err instanceof Error ? err.message : String(err),
                    contactId: contact.id,
                    projectId: params.projectId,
                }, '[lattice] extraction failed for contact')
            }
        }

        const durationMs = Date.now() - startedAt
        // Wall-clock histogram regardless of outcome — operators want
        // to chart "is the extractor getting slower" without slicing
        // by error path.
        extractDurationSeconds.observe(durationMs / 1000, {
            scope: params.request.contactId ? 'single_contact' : 'project_fanout',
        })

        return {
            contactsScanned: contacts.length,
            patternsExtracted,
            patternsSuperseded,
            durationMs,
        }
    },

    /** Fetch a single behavior_pattern memory item by id, project-scoped. */
    async getById(params: {
        projectId: string
        patternId: string
    }): Promise<ClawdbotMemoryItem | null> {
        const item = await memoryRepo().findOne({
            where: { id: params.patternId, projectId: params.projectId, type: MemoryItemType.BEHAVIOR_PATTERN },
        })
        return item ?? null
    },
})

async function loadOrThrow(log: FastifyBaseLogger, contactId: string): Promise<ClawdbotContact> {
    const contact = await agentContactService(log).get(contactId)
    if (!contact) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { entityId: contactId, entityType: 'AgentContact' },
        })
    }
    return contact
}

async function extractForContact(params: {
    log: FastifyBaseLogger
    platformId: string
    projectId: string
    contact: ClawdbotContact
    windowDays: number
}): Promise<{ created: number, superseded: number }> {
    const { log, platformId, projectId, contact, windowDays } = params

    const since = new Date(Date.now() - windowDays * 86_400_000).toISOString()
    const timezone = readTimezone(contact)
    const eventTypeConfig = latticeConfigService.getEventTypes(projectId)

    // ── Pull event slices in parallel. The list method returns DESC by
    //    occurredAt; algorithms re-sort as needed.
    //
    //    Event-type lists are operator-configurable (per-deployment env
    //    var; per-project storage in a future PR) — so a SaaS customer
    //    using LOGIN + FEATURE_USED instead of PURCHASE can drive the
    //    same algorithms by overriding LATTICE_PURCHASE_EVENT_TYPES. ───
    const [purchaseEvents, engagementEvents, sentEvents] = await Promise.all([
        listEventsForTypes(log, projectId, contact.id, eventTypeConfig.purchaseEventTypes, since),
        listEventsForTypes(log, projectId, contact.id, eventTypeConfig.engagementEventTypes, since),
        listEventsForTypes(log, projectId, contact.id, eventTypeConfig.sentEventTypes, since),
    ])

    const purchases = purchaseEvents.map(toPurchaseEvent)
    // Send-time preference uses any event where the contact actively engaged.
    const engagement: EngagementEvent[] = engagementEvents.map(toEngagementEvent)
    const sent: CampaignSentEvent[] = sentEvents.map(toCampaignSentEvent)
    // Channel preference: redemption rate per channel = redeemed / sent.
    // The "redeemed" track is the engagement events that came in via the
    // channel — same source list as engagement, just used for the rate
    // calculation rather than the time-of-day histogram.
    const redeemed: EngagementEvent[] = engagement

    // ── Run all seven algorithms. Each returns 0 or 1 pattern, except
    //    bundle which can return many (one per qualifying pair). ────────
    const next: BehaviorPatternMetadata[] = []
    const r1 = extractRecurringPurchase(purchases, contact.id, timezone, windowDays)
    if (r1) next.push(r1)
    const r2 = extractDayOfWeek(purchases, contact.id, timezone, windowDays)
    if (r2) next.push(r2)
    const r3 = extractTimeOfDay(purchases, contact.id, timezone, windowDays)
    if (r3) next.push(r3)
    const r4 = extractProductPreference(purchases, contact.id, windowDays)
    if (r4) next.push(r4)
    next.push(...extractBundles(purchases, contact.id, windowDays))
    const r6 = extractSendTimePreference(engagement, contact.id, timezone, windowDays)
    if (r6) next.push(r6)
    const r7 = extractChannelPreference(sent, redeemed, contact.id, windowDays)
    if (r7) next.push(r7)

    if (next.length === 0) {
        return { created: 0, superseded: 0 }
    }

    // ── Persist. For each new pattern, supersede any existing active
    //    pattern of the same kind for this contact (same productExternalIds
    //    set for BUNDLE) so the monitor doesn't double-count.
    //
    //    Each (insert new + supersede stale) pair runs in a single
    //    transaction so a crash mid-flow can never leave a deactivated
    //    old pattern with no live replacement. The transaction scope
    //    is per-pattern (not per-contact) so a failure on one kind
    //    doesn't roll back the kinds that already landed cleanly. ──────
    const existing = await listExistingPatterns({ projectId, contactId: contact.id })
    let created = 0
    let superseded = 0

    for (const meta of next) {
        const newId = apId()
        const now = new Date().toISOString()
        const stale = existing.find((e) => isReplacementFor(meta, e.metadata as BehaviorPatternMetadata | null))

        await databaseConnection().transaction(async (manager) => {
            await manager.insert(AgentMemoryItemEntity, {
                id: newId,
                platformId,
                projectId,
                locationId: null,
                chatbotId: null,
                type: MemoryItemType.BEHAVIOR_PATTERN,
                content: renderPatternSummary(meta),
                category: 'lattice',
                importance: 6,
                source: MemoryItemSource.INFERRED,
                sessionKey: null,
                // Link via chatIdentityId when present so the existing
                // memory-by-identity index applies; the contactId in metadata
                // is the authoritative pointer either way.
                chatIdentityId: contact.chatIdentityId ?? null,
                metadata: meta,
                embedding: null,
                scope: MemoryScope.PROJECT,
                status: MemoryStatus.CONFIRMED,
                confidence: meta.confidence,
                impact: MemoryImpact.HIGH,
                supersededById: null,
                confirmedByUserId: null,
                confirmedAt: now,
                negativeRatingCount: 0,
                validFrom: now,
                validTo: null,
                learnedAt: now,
                lastAccessedAt: now,
            })

            if (stale) {
                await manager.update(
                    AgentMemoryItemEntity,
                    { id: stale.id },
                    {
                        status: MemoryStatus.SUPERSEDED,
                        supersededById: newId,
                        validTo: now,
                        metadata: {
                            ...(stale.metadata as Record<string, unknown> | null ?? {}),
                            active: false,
                        },
                    },
                )
            }
        })

        created += 1
        if (stale) superseded += 1

        // Prometheus counters — one per lifecycle event. Labels are
        // pattern-kind only (deliberately not contactId / projectId)
        // to keep cardinality bounded; per-tenant slicing is done
        // later via the audit log stream.
        patternsExtractedTotal.inc({ kind: meta.patternKind })
        if (stale) patternsSupersededTotal.inc({ kind: meta.patternKind })

        // Audit trail — one structured event per pattern lifecycle change.
        // Tagged with audit='lattice' so log-shipper rules can route the
        // stream to a compliance index without false positives from
        // unrelated [lattice] info logs.
        log.info({
            audit: 'lattice',
            event: 'pattern.extracted',
            patternMemoryId: newId,
            patternKind: meta.patternKind,
            contactId: contact.id,
            projectId,
            confidence: meta.confidence,
            observationCount: meta.observationCount,
        }, '[lattice-audit] pattern.extracted')

        if (stale) {
            log.info({
                audit: 'lattice',
                event: 'pattern.superseded',
                patternMemoryId: stale.id,
                supersededByMemoryId: newId,
                patternKind: meta.patternKind,
                contactId: contact.id,
                projectId,
            }, '[lattice-audit] pattern.superseded')
        }
    }

    log.info({
        contactId: contact.id,
        projectId,
        created,
        superseded,
        kinds: next.map((p) => p.patternKind),
    }, '[lattice] patterns extracted')

    return { created, superseded }
}

// ─── Helpers ─────────────────────────────────────────────────────────

/**
 * Pulls the union of events across the given types for a single
 * contact. Fans out as one query per type (the existing service
 * filters by single eventType) and concatenates. Caps the per-type
 * fetch at MAX_EVENTS_PER_CONTACT — the algorithms saturate well
 * before the cap so pulling more is just IO.
 */
async function listEventsForTypes(
    log: FastifyBaseLogger,
    projectId: string,
    contactId: string,
    eventTypes: ContactEventType[],
    since: string,
): Promise<ClawdbotContactEvent[]> {
    if (eventTypes.length === 0) return []
    const slices = await Promise.all(
        eventTypes.map((eventType) =>
            agentContactEventService(log).list({
                projectId, contactId, eventType, since,
                limit: MAX_EVENTS_PER_CONTACT,
            }),
        ),
    )
    return slices.flat()
}

async function listExistingPatterns(params: {
    projectId: string
    contactId: string
}): Promise<ClawdbotMemoryItem[]> {
    // Postgres JSONB containment — narrows to patterns whose
    // metadata.contactId matches. The composite project+type index
    // pre-filters; the JSONB op runs on the small slice that survives.
    return memoryRepo().createQueryBuilder('m')
        .where('m."projectId" = :projectId', { projectId: params.projectId })
        .andWhere('m."type" = :type', { type: MemoryItemType.BEHAVIOR_PATTERN })
        .andWhere('m."status" = :status', { status: MemoryStatus.CONFIRMED })
        .andWhere(`m."metadata" @> :match::jsonb`, {
            match: JSON.stringify({ contactId: params.contactId, active: true }),
        })
        .getMany()
}

function isReplacementFor(next: BehaviorPatternMetadata, prev: BehaviorPatternMetadata | null): boolean {
    if (!prev) return false
    if (prev.patternKind !== next.patternKind) return false
    if (next.patternKind === BehaviorPatternKind.BUNDLE) {
        // Match on the unordered product pair so each bundle replaces its
        // own predecessor and a new bundle pair coexists alongside.
        const a = [...(prev.productExternalIds ?? [])].sort().join('|')
        const b = [...(next.productExternalIds ?? [])].sort().join('|')
        return a === b
    }
    if (next.patternKind === BehaviorPatternKind.PRODUCT_PREFERENCE) {
        const a = (prev.productExternalIds ?? [])[0]
        const b = (next.productExternalIds ?? [])[0]
        return a === b
    }
    if (next.patternKind === BehaviorPatternKind.CHANNEL_PREFERENCE) {
        return prev.preferredChannel === next.preferredChannel
    }
    return true
}

function readTimezone(contact: ClawdbotContact): string | undefined {
    const md = contact.metadata as Record<string, unknown> | null
    if (!md) return undefined
    const tz = md.timezone ?? md.tz
    return typeof tz === 'string' ? tz : undefined
}

function toPurchaseEvent(ev: ClawdbotContactEvent): PurchaseEvent {
    const data = (ev.eventData ?? {}) as Record<string, unknown>
    return {
        occurredAtIso: ev.occurredAt,
        total: typeof data.total === 'number' ? data.total : undefined,
        currency: typeof data.currency === 'string' ? data.currency : undefined,
        items: Array.isArray(data.items)
            ? (data.items as Array<Record<string, unknown>>).map((i) => ({
                name: typeof i.name === 'string' ? i.name : '',
                quantity: typeof i.quantity === 'number' ? i.quantity : undefined,
                price: typeof i.price === 'number' ? i.price : undefined,
            })).filter((i) => i.name)
            : undefined,
    }
}

function toEngagementEvent(ev: ClawdbotContactEvent): EngagementEvent {
    const data = (ev.eventData ?? {}) as Record<string, unknown>
    return {
        occurredAtIso: ev.occurredAt,
        channel: typeof data.channel === 'string' ? data.channel : undefined,
    }
}

function toCampaignSentEvent(ev: ClawdbotContactEvent): CampaignSentEvent {
    const data = (ev.eventData ?? {}) as Record<string, unknown>
    return {
        channel: typeof data.channel === 'string' ? data.channel : undefined,
    }
}

function renderPatternSummary(meta: BehaviorPatternMetadata): string {
    const conf = `${Math.round(meta.confidence * 100)}% confidence`
    const obs = `${meta.observationCount} obs`
    switch (meta.patternKind) {
        case BehaviorPatternKind.RECURRING_PURCHASE:
            return `Buys every ~${meta.cadence?.periodDays} days (${conf}, ${obs})`
        case BehaviorPatternKind.DAY_OF_WEEK: {
            const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
            return `Tends to purchase on ${days[meta.cadence?.dayOfWeek ?? 0]} (${conf}, ${obs})`
        }
        case BehaviorPatternKind.TIME_OF_DAY:
            return `Tends to purchase around ${meta.cadence?.timeOfDayLocal ?? '?'} (${conf}, ${obs})`
        case BehaviorPatternKind.PRODUCT_PREFERENCE:
            return `Prefers ${meta.productExternalIds?.[0] ?? 'a product'} (${conf}, ${obs})`
        case BehaviorPatternKind.BUNDLE:
            return `Often pairs ${(meta.productExternalIds ?? []).join(' + ')} (${conf}, ${obs})`
        case BehaviorPatternKind.SEND_TIME_PREFERENCE:
            return `Engages most around ${meta.cadence?.timeOfDayLocal ?? '?'} (${conf}, ${obs})`
        case BehaviorPatternKind.CHANNEL_PREFERENCE:
            return `Best channel: ${meta.preferredChannel ?? '?'} (${conf}, ${obs})`
        case BehaviorPatternKind.CHURN_RISK:
            return `Churn-risk signal — leading-indicator drop (${conf})`
        case BehaviorPatternKind.PRICE_SENSITIVITY:
            return `Price-sensitive segment (${conf})`
    }
}
