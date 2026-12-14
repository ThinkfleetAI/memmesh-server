import {
    apId,
    ClawdbotChatIdentity,
    ClawdbotChatIdentityLink,
    CreateChatIdentityRequest,
    LinkChatIdentityRequest,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { AgentChatIdentityEntity } from './agent-chat-identity-entity'
import { AgentChatIdentityLinkEntity } from './agent-chat-identity-link-entity'

const identityRepo = repoFactory(AgentChatIdentityEntity)
const linkRepo = repoFactory(AgentChatIdentityLinkEntity)

export const agentChatIdentityService = (log: FastifyBaseLogger) => ({
    async create(params: {
        projectId: string
        request: CreateChatIdentityRequest
    }): Promise<ClawdbotChatIdentity> {
        const identity = identityRepo().create({
            id: apId(),
            projectId: params.projectId,
            displayName: params.request.displayName ?? null,
            userId: params.request.userId ?? null,
            metadata: params.request.metadata ?? null,
        })
        const saved = await identityRepo().save(identity)
        log.info({ identityId: saved.id }, 'Chat identity created')
        return saved
    },

    async get(identityId: string): Promise<ClawdbotChatIdentity | null> {
        return identityRepo().findOneBy({ id: identityId })
    },

    async list(projectId: string): Promise<ClawdbotChatIdentity[]> {
        return identityRepo().find({
            where: { projectId },
            order: { created: 'DESC' },
        })
    },

    async delete(identityId: string, projectId: string): Promise<void> {
        await identityRepo().delete({ id: identityId, projectId })
    },

    /**
     * Link a channel-specific user ID to a chat identity.
     * If a link already exists for this channel+platformUserId, update the identity.
     */
    async linkIdentity(params: {
        chatIdentityId: string
        request: LinkChatIdentityRequest
    }): Promise<ClawdbotChatIdentityLink> {
        // Check if a link already exists for this channel user
        const existing = await linkRepo().findOneBy({
            channelType: params.request.channelType,
            platformUserId: params.request.platformUserId,
        })

        if (existing) {
            // Update to point to new identity
            await linkRepo().update({ id: existing.id }, {
                chatIdentityId: params.chatIdentityId,
                displayName: params.request.displayName ?? existing.displayName,
            } as Partial<ClawdbotChatIdentityLink>)
            return linkRepo().findOneByOrFail({ id: existing.id })
        }

        const link = linkRepo().create({
            id: apId(),
            chatIdentityId: params.chatIdentityId,
            channelType: params.request.channelType,
            platformUserId: params.request.platformUserId,
            displayName: params.request.displayName ?? null,
        })
        return linkRepo().save(link)
    },

    /**
     * Resolve a chat identity from a channel-specific user ID.
     */
    async resolveIdentity(params: {
        channelType: string
        platformUserId: string
    }): Promise<ClawdbotChatIdentity | null> {
        const link = await linkRepo().findOneBy({
            channelType: params.channelType,
            platformUserId: params.platformUserId,
        })
        if (!link) return null
        return identityRepo().findOneBy({ id: link.chatIdentityId })
    },

    /**
     * Get all links for an identity.
     */
    async getLinks(chatIdentityId: string): Promise<ClawdbotChatIdentityLink[]> {
        return linkRepo().find({
            where: { chatIdentityId },
            order: { created: 'DESC' },
        })
    },

    /**
     * Remove a specific link.
     */
    async unlinkIdentity(linkId: string): Promise<void> {
        await linkRepo().delete({ id: linkId })
    },

    /**
     * Get or create a chat identity for a signed-in user (by userId + projectId).
     * Used for user-scoped persistent memory.
     */
    async getOrCreateByUserId(params: {
        projectId: string
        userId: string
        displayName?: string
    }): Promise<ClawdbotChatIdentity> {
        const existing = await identityRepo().findOneBy({
            projectId: params.projectId,
            userId: params.userId,
        })
        if (existing) return existing
        return this.create({
            projectId: params.projectId,
            request: {
                userId: params.userId,
                displayName: params.displayName,
            },
        })
    },
})
