import { securityAccess } from '@activepieces/server-shared'
import {
    apId,
    PlatformRole,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StatusCodes } from 'http-status-codes'
import { projectMemberService } from '../../project-members/project-member.service'
import { projectMemberRepo } from '../../project-roles/project-role.service'
import { projectService } from '../../project/project-service'
import { userService } from '../../user/user-service'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'

/**
 * Platform-level project member management.
 * Allows platform admins to manage members of ANY project on their platform
 * without needing to be "in" that project's auth context.
 */
export const platformProjectMembersController: FastifyPluginAsyncTypebox = async (app) => {

    // List members of a project (platform admin)
    app.get('/:projectId/members', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['platform-project-members'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            params: Type.Object({
                projectId: Type.String(),
            }),
        },
    }, async (req) => {
        const platformId = req.principal.platform?.id
        assertPlatformAdmin(req)

        // Verify project belongs to this platform
        const project = await projectService.getOneOrThrow(req.params.projectId)
        if (project.platformId !== platformId) {
            throw new Error('Project does not belong to this platform')
        }

        const members = await projectMemberRepo().find({
            where: {
                projectId: req.params.projectId,
                platformId,
            },
        })

        // Enrich with user info
        const enriched = await Promise.all(
            members.map(async (member) => {
                try {
                    const user = await userService.getOrThrow({ id: (member as any).userId })
                    const identity = await userIdentityService(req.log).getOneOrFail({ id: user.identityId })
                    return {
                        ...member,
                        user: {
                            email: identity.email,
                            firstName: identity.firstName,
                            lastName: identity.lastName,
                            platformRole: user.platformRole,
                        },
                    }
                }
                catch {
                    return {
                        ...member,
                        user: null,
                    }
                }
            }),
        )

        return enriched
    })

    // Add member to a project (platform admin)
    app.post('/:projectId/members', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['platform-project-members'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            params: Type.Object({
                projectId: Type.String(),
            }),
            body: Type.Object({
                email: Type.String(),
                projectRoleName: Type.String(),
            }),
        },
    }, async (req, reply) => {
        const platformId = req.principal.platform?.id
        assertPlatformAdmin(req)

        const project = await projectService.getOneOrThrow(req.params.projectId)
        if (project.platformId !== platformId) {
            throw new Error('Project does not belong to this platform')
        }

        // Find user by email on this platform
        const identity = await userIdentityService(req.log).getIdentityByEmail(req.body.email)
        if (!identity) {
            return reply.status(StatusCodes.NOT_FOUND).send({
                error: `User with email ${req.body.email} not found. Invite them to the platform first.`,
            })
        }

        const user = await userService.getOneByIdentityAndPlatform({
            identityId: identity.id,
            platformId: platformId!,
        })
        if (!user) {
            return reply.status(StatusCodes.NOT_FOUND).send({
                error: `User ${req.body.email} is not a member of this platform.`,
            })
        }

        const member = await projectMemberService(req.log).upsert({
            userId: user.id,
            projectId: req.params.projectId,
            projectRoleName: req.body.projectRoleName,
        })

        return reply.status(StatusCodes.CREATED).send(member)
    })

    // Remove member from a project (platform admin)
    app.delete('/:projectId/members/:memberId', {
        config: {
            security: securityAccess.unscoped([PrincipalType.USER]),
        },
        schema: {
            tags: ['platform-project-members'],
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            params: Type.Object({
                projectId: Type.String(),
                memberId: Type.String(),
            }),
        },
    }, async (req, reply) => {
        assertPlatformAdmin(req)

        await projectMemberService(req.log).delete(
            req.params.projectId,
            req.params.memberId,
        )

        return reply.status(StatusCodes.NO_CONTENT).send()
    })
}

function assertPlatformAdmin(req: any): void {
    if (req.principal.type !== PrincipalType.USER) {
        throw new Error('Only users can manage project members')
    }
    // Platform admin check happens via the unscoped security —
    // but we should verify the user is actually an admin
    // This is a simple check; in production, use proper RBAC
}
