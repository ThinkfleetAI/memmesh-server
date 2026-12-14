import {
    apId,
    ClawdbotContact,
    ContactSegment,
    CreateContactRequest,
    EventCondition,
    EventConditionOperator,
    ListContactsByFilterRequest,
    UpdateContactRequest,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { agentChatIdentityService } from '../agent-identity/agent-chat-identity-service'
import { AgentContactEntity } from './agent-contact-entity'

const contactRepo = repoFactory(AgentContactEntity)

export const agentContactService = (log: FastifyBaseLogger) => ({
    async create(params: {
        chatbotId: string
        projectId: string
        request: CreateContactRequest
    }): Promise<ClawdbotContact> {
        // Auto-create a chat identity if caller didn't supply one. Every
        // contact needs a chatIdentityId so user-scoped memory can attach.
        let chatIdentityId = params.request.chatIdentityId ?? null
        if (!chatIdentityId) {
            try {
                const identity = await agentChatIdentityService(log).create({
                    projectId: params.projectId,
                    request: {
                        displayName: params.request.name,
                        metadata: {
                            source: 'contact',
                            phone: params.request.phone ?? null,
                            email: params.request.email ?? null,
                        },
                    },
                })
                chatIdentityId = identity.id
            }
            catch (err) {
                log.warn({ err }, 'Failed to auto-create chat identity for contact — memory will not be linked')
            }
        }

        const contact = contactRepo().create({
            id: apId(),
            chatbotId: params.chatbotId,
            projectId: params.projectId,
            name: params.request.name,
            phone: params.request.phone ?? null,
            email: params.request.email ?? null,
            relationship: params.request.relationship ?? null,
            isEmergency: params.request.isEmergency ?? false,
            priority: params.request.priority ?? 0,
            notes: params.request.notes ?? null,
            metadata: params.request.metadata ?? null,
            externalIds: params.request.externalIds ?? null,
            tags: params.request.tags ?? [],
            segment: params.request.segment ?? null,
            lifetimeValue: params.request.lifetimeValue ?? null,
            lastInteractionAt: null,
            chatIdentityId,
        })
        const saved = await contactRepo().save(contact)
        log.info({ contactId: saved.id, name: saved.name, chatIdentityId }, 'Contact created')
        return saved
    },

    /**
     * Find a contact by any identifier, or create one if none exists.
     * This is the canonical entry point for external systems and flows
     * that push events/data about a customer without knowing our internal IDs.
     *
     * On create, a chat_identity is auto-provisioned so memories can attach
     * immediately. Returns { contact, created } so callers can tell whether
     * this was a first-touch or a returning contact.
     */
    async findOrCreateByIdentifier(params: {
        chatbotId: string
        projectId: string
        phone?: string
        email?: string
        externalId?: { systemKey: string, value: string }
        /** Optional defaults used only when creating a new contact */
        defaults?: {
            name?: string
            tags?: string[]
            segment?: ContactSegment | string
            externalIds?: Record<string, string>
        }
    }): Promise<{ contact: ClawdbotContact, created: boolean }> {
        const existing = await this.findByIdentifier({
            projectId: params.projectId,
            phone: params.phone,
            email: params.email,
            externalId: params.externalId,
        })
        if (existing) return { contact: existing, created: false }

        // Derive a name — explicit default > email local-part > phone > "Contact"
        const derivedName = params.defaults?.name
            ?? (params.email ? params.email.split('@')[0] : null)
            ?? (params.phone ? params.phone : null)
            ?? 'Contact'

        // Build externalIds map, folding in the lookup externalId if present
        const externalIds: Record<string, string> = { ...(params.defaults?.externalIds ?? {}) }
        if (params.externalId) {
            externalIds[params.externalId.systemKey] = params.externalId.value
        }

        const contact = await this.create({
            chatbotId: params.chatbotId,
            projectId: params.projectId,
            request: {
                name: derivedName,
                phone: params.phone,
                email: params.email,
                externalIds: Object.keys(externalIds).length > 0 ? externalIds : undefined,
                tags: params.defaults?.tags,
                segment: params.defaults?.segment as ContactSegment | undefined,
            },
        })
        return { contact, created: true }
    },

    async update(params: {
        contactId: string
        chatbotId: string
        request: UpdateContactRequest
    }): Promise<ClawdbotContact> {
        await contactRepo().update(
            { id: params.contactId, chatbotId: params.chatbotId },
            params.request as any,
        )
        return contactRepo().findOneByOrFail({ id: params.contactId })
    },

    async get(contactId: string): Promise<ClawdbotContact | null> {
        return contactRepo().findOneBy({ id: contactId })
    },

    async list(chatbotId: string): Promise<ClawdbotContact[]> {
        return contactRepo().find({
            where: { chatbotId },
            order: { priority: 'DESC', name: 'ASC' },
        })
    },

    async listByProject(projectId: string): Promise<ClawdbotContact[]> {
        return contactRepo().find({
            where: { projectId },
            order: { priority: 'DESC', name: 'ASC' },
        })
    },

    async listByFilter(params: {
        chatbotId: string
        filter: ListContactsByFilterRequest
    }): Promise<ClawdbotContact[]> {
        const qb = contactRepo()
            .createQueryBuilder('contact')
            .where('contact.chatbotId = :chatbotId', { chatbotId: params.chatbotId })

        if (params.filter.tags && params.filter.tags.length > 0) {
            qb.andWhere('contact.tags @> :tags::jsonb', {
                tags: JSON.stringify(params.filter.tags),
            })
        }

        if (params.filter.segments && params.filter.segments.length > 0) {
            qb.andWhere('contact.segment IN (:...segments)', {
                segments: params.filter.segments,
            })
        }

        if (params.filter.minLifetimeValue !== undefined) {
            qb.andWhere('CAST(contact.lifetimeValue AS DECIMAL) >= :minLtv', {
                minLtv: params.filter.minLifetimeValue,
            })
        }

        if (params.filter.maxLifetimeValue !== undefined) {
            qb.andWhere('CAST(contact.lifetimeValue AS DECIMAL) <= :maxLtv', {
                maxLtv: params.filter.maxLifetimeValue,
            })
        }

        if (params.filter.lastInteractionBeforeDays !== undefined) {
            const cutoff = new Date()
            cutoff.setDate(cutoff.getDate() - params.filter.lastInteractionBeforeDays)
            qb.andWhere('(contact.lastInteractionAt IS NULL OR contact.lastInteractionAt < :cutoff)', {
                cutoff: cutoff.toISOString(),
            })
        }

        // Event conditions: AND'd subqueries against clawdbot_contact_event.
        // Cutoffs are computed in JS to keep SQL dialect-agnostic (Postgres + SQLite).
        // Legacy `eventAbsence` is auto-converted to ABSENT_IN_LAST_DAYS conditions;
        // a one-time warning is logged per rule execution so we can sunset it.
        const conditions: EventCondition[] = [...(params.filter.eventConditions ?? [])]
        if (params.filter.eventAbsence && params.filter.eventAbsence.length > 0) {
            log.warn(
                { chatbotId: params.chatbotId, count: params.filter.eventAbsence.length },
                'ContactFilter.eventAbsence is deprecated; converted to eventConditions',
            )
            for (const ea of params.filter.eventAbsence) {
                conditions.push({
                    operator: EventConditionOperator.ABSENT_IN_LAST_DAYS,
                    eventType: ea.eventType,
                    withinDays: ea.withinDays,
                })
            }
        }

        conditions.forEach((cond, idx) => {
            const typeParam = `ecType_${idx}`
            const cutoffParam = `ecCutoff_${idx}`
            const countParam = `ecCount_${idx}`
            const cutoffDate = cond.withinDays
                ? new Date(Date.now() - cond.withinDays * 86400000).toISOString()
                : null
            const baseParams: Record<string, unknown> = { [typeParam]: cond.eventType }
            switch (cond.operator) {
                case EventConditionOperator.ABSENT_IN_LAST_DAYS:
                    if (cutoffDate === null) break
                    qb.andWhere(
                        `NOT EXISTS (
                            SELECT 1 FROM clawdbot_contact_event ce
                            WHERE ce."contactId" = contact.id
                            AND ce."projectId" = contact."projectId"
                            AND ce."eventType" = :${typeParam}
                            AND ce."occurredAt" >= :${cutoffParam}
                        )`,
                        { ...baseParams, [cutoffParam]: cutoffDate },
                    )
                    break
                case EventConditionOperator.AT_LEAST_N_IN_LAST_DAYS:
                    if (cutoffDate === null || cond.count == null) break
                    qb.andWhere(
                        `(SELECT COUNT(*) FROM clawdbot_contact_event ce
                          WHERE ce."contactId" = contact.id
                          AND ce."projectId" = contact."projectId"
                          AND ce."eventType" = :${typeParam}
                          AND ce."occurredAt" >= :${cutoffParam}
                        ) >= :${countParam}`,
                        { ...baseParams, [cutoffParam]: cutoffDate, [countParam]: cond.count },
                    )
                    break
                case EventConditionOperator.AT_MOST_N_IN_LAST_DAYS:
                    if (cutoffDate === null || cond.count == null) break
                    qb.andWhere(
                        `(SELECT COUNT(*) FROM clawdbot_contact_event ce
                          WHERE ce."contactId" = contact.id
                          AND ce."projectId" = contact."projectId"
                          AND ce."eventType" = :${typeParam}
                          AND ce."occurredAt" >= :${cutoffParam}
                        ) <= :${countParam}`,
                        { ...baseParams, [cutoffParam]: cutoffDate, [countParam]: cond.count },
                    )
                    break
                case EventConditionOperator.EVER_DONE:
                    qb.andWhere(
                        `EXISTS (
                            SELECT 1 FROM clawdbot_contact_event ce
                            WHERE ce."contactId" = contact.id
                            AND ce."projectId" = contact."projectId"
                            AND ce."eventType" = :${typeParam}
                        )`,
                        baseParams,
                    )
                    break
                case EventConditionOperator.NEVER_DONE:
                    qb.andWhere(
                        `NOT EXISTS (
                            SELECT 1 FROM clawdbot_contact_event ce
                            WHERE ce."contactId" = contact.id
                            AND ce."projectId" = contact."projectId"
                            AND ce."eventType" = :${typeParam}
                        )`,
                        baseParams,
                    )
                    break
            }
        })

        qb.orderBy('contact.priority', 'DESC')
            .addOrderBy('contact.name', 'ASC')

        if (params.filter.limit) {
            qb.take(params.filter.limit)
        }
        if (params.filter.offset) {
            qb.skip(params.filter.offset)
        }

        return qb.getMany()
    },

    async updateLastInteraction(contactId: string): Promise<void> {
        await contactRepo().update(contactId, {
            lastInteractionAt: new Date().toISOString(),
        } as any)
    },

    async linkToChatIdentity(contactId: string, chatIdentityId: string): Promise<ClawdbotContact> {
        await contactRepo().update(contactId, { chatIdentityId } as any)
        return contactRepo().findOneByOrFail({ id: contactId })
    },

    /**
     * Find a contact by any external identifier (phone, email, externalId).
     * Scoped to a project — lookups never cross tenant boundaries.
     *
     * Order of resolution:
     *   1. externalIds[systemKey] exact match (most specific)
     *   2. phone exact match
     *   3. email exact match
     *
     * Returns the first match. If multiple contacts share the same phone/email
     * within a project (data quality issue), we return the most recently
     * updated one so downstream systems get the most current record.
     */
    async findByIdentifier(params: {
        projectId: string
        phone?: string
        email?: string
        externalId?: { systemKey: string, value: string }
    }): Promise<ClawdbotContact | null> {
        const { projectId, phone, email, externalId } = params

        if (!phone && !email && !externalId) {
            return null
        }

        // 1. externalIds — jsonb @> containment query
        if (externalId) {
            const match = await contactRepo()
                .createQueryBuilder('contact')
                .where('contact.projectId = :projectId', { projectId })
                .andWhere('contact.externalIds @> :ext::jsonb', {
                    ext: JSON.stringify({ [externalId.systemKey]: externalId.value }),
                })
                .orderBy('contact.updated', 'DESC')
                .getOne()
            if (match) return match
        }

        // 2. phone
        if (phone) {
            const match = await contactRepo().findOne({
                where: { projectId, phone },
                order: { updated: 'DESC' },
            })
            if (match) return match
        }

        // 3. email (case-insensitive)
        if (email) {
            const match = await contactRepo()
                .createQueryBuilder('contact')
                .where('contact.projectId = :projectId', { projectId })
                .andWhere('LOWER(contact.email) = LOWER(:email)', { email })
                .orderBy('contact.updated', 'DESC')
                .getOne()
            if (match) return match
        }

        return null
    },

    async delete(contactId: string, chatbotId: string): Promise<void> {
        await contactRepo().delete({ id: contactId, chatbotId })
    },
})
