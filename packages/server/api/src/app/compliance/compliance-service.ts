import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { databaseConnection } from '../database/database-connection'
import { userService } from '../user/user-service'
import { projectMemberService } from '../project-members/project-member.service'
import { floByteAuditEventRepo } from '../flobyte/audit-logs/audit-event.service'
import { memoryClient } from '../memory-client'
import { AgentChatIdentityEntity } from '../chatbot/agent-identity/agent-chat-identity-entity'
import { AgentMemoryItemEntity } from '../chatbot/agent-memory/agent-memory-item-entity'
import { AgentUserProfileEntity } from '../chatbot/agent-memory/agent-user-profile-entity'
import { AgentContactEntity } from '../chatbot/agent-contact/agent-contact-entity'
import { UserIdentityEntity } from '../authentication/user-identity/user-identity-entity'

const chatIdentityRepo = repoFactory(AgentChatIdentityEntity)
const memoryItemRepo = repoFactory(AgentMemoryItemEntity)
const userProfileRepo = repoFactory(AgentUserProfileEntity)
const contactRepo = repoFactory(AgentContactEntity)
const userIdentityRepo = repoFactory(UserIdentityEntity)

export type ComplianceExportResult = {
    userId: string
    email: string | null
    exportedAt: string
    data: Record<string, unknown>
}

export type ComplianceEraseResult = {
    userId: string
    erasedAt: string
    fieldsAnonymized: number
}

/**
 * Platform-level GDPR compliance — account-holder data export (Art. 15) and
 * erasure (Art. 17). Distinct from the per-subject memory-compliance surface
 * (`/v1/projects/:projectId/memory-compliance/*`) which erases an end-user
 * "subject" via the engine; this one starts from a platform `userId`.
 *
 * Strategy: anonymize the user's own PII rows (account identity + contacts) so
 * referential integrity survives, hard-delete derived behavioural data (memory
 * items + profile snapshots), and best-effort call the engine's subject
 * hard-delete so engine-side events / alert fires + an audit tombstone are
 * cleaned too. A user maps to memory via `clawdbot_chat_identity` rows where
 * `userId = <user>`; memory, profiles, and contacts hang off those ids.
 */
export const complianceService = (log: FastifyBaseLogger) => ({
    async exportUserData(params: { userId: string; platformId: string }): Promise<ComplianceExportResult> {
        const { userId, platformId } = params
        log.info({ userId }, '[compliance] Exporting user data')

        const user = await userService.getOneOrFail({ id: userId })
        const identity = await userIdentityRepo().findOneBy({ id: user.identityId })

        const projectIds = await projectMemberService(log).getIdsOfProjects({ userId, platformId })

        const identities = await chatIdentityRepo().find({ where: { userId } })
        const chatIdentityIds = identities.map((i) => i.id)

        const memories = chatIdentityIds.length === 0 ? [] : await memoryItemRepo().find({
            where: { chatIdentityId: In(chatIdentityIds) },
            take: 10000,
        })
        const contacts = chatIdentityIds.length === 0 ? [] : await contactRepo().find({
            where: { chatIdentityId: In(chatIdentityIds) },
            take: 10000,
        })
        const profiles = chatIdentityIds.length === 0 ? [] : await userProfileRepo().find({
            where: { chatIdentityId: In(chatIdentityIds) },
            take: 10000,
        })
        const auditEvents = await floByteAuditEventRepo().find({
            where: { platformId, userId },
            order: { created: 'DESC' },
            take: 10000,
        })

        return {
            userId,
            email: identity?.email ?? null,
            exportedAt: new Date().toISOString(),
            data: {
                user: {
                    id: user.id,
                    identityId: user.identityId,
                    platformId: user.platformId,
                    platformRole: user.platformRole,
                    status: user.status,
                    created: user.created,
                    updated: user.updated,
                },
                identity: isNil(identity) ? null : {
                    email: identity.email,
                    firstName: identity.firstName,
                    lastName: identity.lastName,
                },
                projectMemberships: projectIds,
                chatIdentities: identities.map((i) => ({ id: i.id, projectId: i.projectId, displayName: i.displayName })),
                memories: memories.map((m) => ({
                    id: m.id,
                    type: m.type,
                    content: m.content,
                    category: m.category,
                    scope: m.scope,
                    created: m.created,
                })),
                contacts: contacts.map((c) => ({
                    id: c.id,
                    name: c.name,
                    email: c.email,
                    phone: c.phone,
                    created: c.created,
                })),
                profiles: profiles.map((p) => ({ id: p.id, projectId: p.projectId, profile: p.profile })),
                auditEvents: auditEvents.map((e) => ({ action: e.action, data: e.data, ip: e.ip, created: e.created })),
            },
        }
    },

    async eraseUserData(params: { userId: string; platformId: string }): Promise<ComplianceEraseResult> {
        const { userId, platformId } = params
        log.info({ userId }, '[compliance] Erasing user data')

        const user = await userService.getOneOrFail({ id: userId })
        const identities = await chatIdentityRepo().find({ where: { userId } })
        const chatIdentityIds = identities.map((i) => i.id)

        let fieldsAnonymized = 0

        // Hard-delete derived memory + anonymize PII rows in one transaction.
        if (chatIdentityIds.length > 0) {
            await databaseConnection().transaction(async (em) => {
                // Memory + profile snapshots are derived behavioural data —
                // hard delete (feedback cascades via FK ON DELETE CASCADE).
                await memoryItemRepo(em).delete({ chatIdentityId: In(chatIdentityIds) })
                await userProfileRepo(em).delete({ chatIdentityId: In(chatIdentityIds) })

                // Contacts hold PII but anchor other records — anonymize in place.
                const contactRes = await contactRepo(em).update(
                    { chatIdentityId: In(chatIdentityIds) },
                    { name: 'Redacted', email: null, phone: null, notes: null, externalIds: {}, metadata: {} } as never,
                )
                fieldsAnonymized += contactRes.affected ?? 0

                // The chat-identity rows themselves only carry a display name.
                const ciRes = await chatIdentityRepo(em).update(
                    { id: In(chatIdentityIds) },
                    { displayName: null, metadata: null } as never,
                )
                fieldsAnonymized += ciRes.affected ?? 0
            })
        }

        // Best-effort: let the engine purge subject-keyed events / alert fires
        // and write an audit tombstone. Engine downtime must not block the core
        // PII erasure above, so this is wrapped and only logged on failure.
        const reason = `GDPR Art. 17 erasure for user ${userId}`
        for (const identity of identities) {
            try {
                await memoryClient.hardDeleteSubject(
                    {
                        subject: { kind: 'contact', externalId: identity.id },
                        reason,
                        dryRun: false,
                        platformId,
                        projectId: identity.projectId,
                    },
                    { platformId, projectId: identity.projectId },
                )
            }
            catch (err) {
                log.warn({ userId, chatIdentityId: identity.id, err }, '[compliance] engine subject hard-delete failed (best-effort)')
            }
        }

        // Anonymize the account identity PII — guard against an identity shared
        // by another platform-user so we don't erase them there too.
        const usersOnIdentity = await userService.getUsersByIdentityId({ identityId: user.identityId })
        if (usersOnIdentity.length <= 1) {
            await userIdentityRepo().update(user.identityId, {
                email: `redacted-${userId}@deleted.invalid`,
                firstName: 'Redacted',
                lastName: 'User',
                imageUrl: null,
                password: '',
                tokenVersion: 'gdpr-erased',
            } as never)
            fieldsAnonymized += 1
        }
        else {
            log.warn({ userId, identityId: user.identityId }, '[compliance] identity shared across platforms — skipping identity PII scrub')
        }

        // Anonymize audit events — remove email and IP.
        await floByteAuditEventRepo()
            .createQueryBuilder()
            .update()
            .set({ userEmail: 'REDACTED', ip: 'REDACTED' })
            .where('userId = :userId AND platformId = :platformId', { userId, platformId })
            .execute()

        // Remove project memberships.
        const projectIds = await projectMemberService(log).getIdsOfProjects({ userId, platformId })
        for (const projectId of projectIds) {
            const members = await projectMemberService(log).list({
                platformId,
                projectId,
                cursorRequest: null,
                limit: 1000,
            })
            for (const member of members.data) {
                if (member.user.id === userId) {
                    await projectMemberService(log).delete(projectId, member.id)
                }
            }
        }

        // Deactivate the account.
        await userService.update({ id: userId, status: 'INACTIVE' } as never)

        log.info({ userId, chatIdentities: chatIdentityIds.length, fieldsAnonymized }, '[compliance] User data erasure completed')
        return { userId, erasedAt: new Date().toISOString(), fieldsAnonymized }
    },
})
