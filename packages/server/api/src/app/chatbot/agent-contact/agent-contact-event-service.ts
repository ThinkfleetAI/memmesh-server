import { apDayjs } from '@activepieces/server-shared'
import {
    apId,
    ClawdbotContactEvent,
    ContactEventType,
    CreateContactEventRequest,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { MoreThanOrEqual } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { SystemJobName } from '../../helper/system-jobs/common'
import { systemJobsSchedule } from '../../helper/system-jobs/system-job'
import { AgentContactEventEntity } from './agent-contact-event-entity'
import { agentContactService } from './agent-contact-service'
import { contactMemoryExtractorService } from '../agent-memory/contact-memory-extractor-service'
import { projectService } from '../../project/project-service'

const contactEventRepo = repoFactory(AgentContactEventEntity)

export const agentContactEventService = (log: FastifyBaseLogger) => ({
    async create(params: {
        projectId: string
        chatbotId?: string
        request: CreateContactEventRequest
    }): Promise<ClawdbotContactEvent> {
        const event = contactEventRepo().create({
            id: apId(),
            contactId: params.request.contactId,
            projectId: params.projectId,
            chatbotId: params.chatbotId ?? null,
            eventType: params.request.eventType,
            title: params.request.title,
            description: params.request.description ?? null,
            eventData: params.request.eventData ?? null,
            occurredAt: params.request.occurredAt ?? new Date().toISOString(),
            source: params.request.source ?? null,
            engagementRuleId: null,
            engagementExecutionId: null,
        })
        const saved = await contactEventRepo().save(event)

        await agentContactService(log).updateLastInteraction(params.request.contactId)

        // Check for event-triggered engagement rules
        await this.dispatchEventTriggeredRules(params.projectId, params.request.eventType, params.request.contactId)

        // Extract structured memory from the event (non-blocking, fire and
        // forget). This is what lets the agent "remember" Bella's pizza order
        // history without the engagement rule having to manually populate it.
        void (async () => {
            try {
                const contact = await agentContactService(log).get(params.request.contactId)
                if (!contact) return
                const platformId = await projectService.getPlatformId(params.projectId)
                await contactMemoryExtractorService(log).extractFromEvent({
                    event: saved,
                    contact,
                    platformId,
                })
            }
            catch (err) {
                log.warn({ err, eventId: saved.id }, 'Async contact memory extraction failed')
            }
        })()

        log.info({
            eventId: saved.id,
            contactId: saved.contactId,
            eventType: saved.eventType,
        }, 'Contact event created')

        return saved
    },

    async dispatchEventTriggeredRules(
        _projectId: string,
        _eventType: string,
        _contactId: string,
    ): Promise<void> {
        // Engagement rules were part of the internal-app product surface and
        // were stripped in Phase 0h. Memory product has no rule dispatcher
        // — contact events are still recorded as substrate for lattice
        // pattern detection.
    },

    async createFromEngagement(params: {
        projectId: string
        chatbotId: string
        contactId: string
        engagementRuleId: string
        engagementExecutionId: string
        title: string
        description?: string
        eventData?: unknown
    }): Promise<ClawdbotContactEvent> {
        const event = contactEventRepo().create({
            id: apId(),
            contactId: params.contactId,
            projectId: params.projectId,
            chatbotId: params.chatbotId,
            eventType: ContactEventType.CAMPAIGN_SENT,
            title: params.title,
            description: params.description ?? null,
            eventData: params.eventData ?? null,
            occurredAt: new Date().toISOString(),
            source: 'engagement-rule',
            engagementRuleId: params.engagementRuleId,
            engagementExecutionId: params.engagementExecutionId,
        })
        return contactEventRepo().save(event)
    },

    async list(params: {
        projectId: string
        contactId?: string
        eventType?: ContactEventType
        since?: string
        limit?: number
        offset?: number
    }): Promise<ClawdbotContactEvent[]> {
        const where: Record<string, unknown> = { projectId: params.projectId }

        if (params.contactId) where.contactId = params.contactId
        if (params.eventType) where.eventType = params.eventType
        if (params.since) where.occurredAt = MoreThanOrEqual(params.since)

        return contactEventRepo().find({
            where,
            order: { occurredAt: 'DESC' },
            take: params.limit ?? 50,
            skip: params.offset ?? 0,
        })
    },

    async getLastEventOfType(contactId: string, eventType: ContactEventType): Promise<ClawdbotContactEvent | null> {
        return contactEventRepo().findOne({
            where: { contactId, eventType },
            order: { occurredAt: 'DESC' },
        })
    },

    async countSince(contactId: string, eventType: ContactEventType, since: Date): Promise<number> {
        return contactEventRepo().count({
            where: {
                contactId,
                eventType,
                occurredAt: MoreThanOrEqual(since.toISOString()) as any,
            },
        })
    },

    async delete(eventId: string, projectId: string): Promise<void> {
        await contactEventRepo().delete({ id: eventId, projectId })
    },

    async findById(eventId: string, projectId: string): Promise<ClawdbotContactEvent | null> {
        const row = await contactEventRepo().findOneBy({ id: eventId, projectId })
        return (row as ClawdbotContactEvent | null) ?? null
    },

    /**
     * Merge-patch the event's `eventData` JSONB column. Used by features
     * that decorate a previously-created event with follow-up state
     * (Lattice winback send → marks the pattern_break event with
     * `winback: { sentAt, executionId, ... }` for idempotency).
     */
    async patchEventData(eventId: string, projectId: string, patch: Record<string, unknown>): Promise<void> {
        const event = await contactEventRepo().findOneBy({ id: eventId, projectId })
        if (!event) return
        const existing = (event.eventData ?? {}) as Record<string, unknown>
        const merged = { ...existing, ...patch }
        await contactEventRepo().update({ id: eventId, projectId }, { eventData: merged })
    },

    async listTypes(projectId: string): Promise<string[]> {
        const rows = await contactEventRepo()
            .createQueryBuilder('ce')
            .select('DISTINCT ce."eventType"', 'eventType')
            .where('ce."projectId" = :projectId', { projectId })
            .orderBy('ce."eventType"', 'ASC')
            .getRawMany()
        return rows.map((r: { eventType: string }) => r.eventType).filter(Boolean)
    },
})
