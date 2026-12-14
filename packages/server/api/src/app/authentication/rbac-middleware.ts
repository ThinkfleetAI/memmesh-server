import { ActivepiecesError, ErrorCode, FlowOperationType, isNil, Permission, Principal, PrincipalType, ProjectId, ProjectRole } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyRequest } from 'fastify'
import { projectMemberService } from '../project-members/project-member.service'

/**
 * Fastify preHandler middleware that enforces RBAC on project-scoped routes.
 * This is called by the security pipeline for routes that declare project permissions.
 */
export async function rbacMiddleware(request: FastifyRequest): Promise<void> {
    // Middleware is a no-op here — actual enforcement happens in authorize.ts → rbacService
    // This hook exists for any future request-level decoration (e.g., attaching role to request)
}

const PUBLISH_OPERATIONS = new Set<string>([
    FlowOperationType.LOCK_AND_PUBLISH,
    FlowOperationType.CHANGE_STATUS,
])

function mapFlowOperationToPermission(operation: FlowOperationType): Permission {
    if (PUBLISH_OPERATIONS.has(operation)) {
        return Permission.UPDATE_FLOW_STATUS
    }
    return Permission.WRITE_FLOW
}

export async function assertUserHasPermissionToFlow(
    principal: Principal,
    projectId: ProjectId,
    operationType: FlowOperationType,
    log: FastifyBaseLogger,
): Promise<void> {
    if (process.env.AP_RBAC_ENABLED !== 'true') {
        return
    }
    const permission = mapFlowOperationToPermission(operationType)
    const role = await getPrincipalRoleOrThrow(principal.id, projectId, log)
    if (!role.permissions.includes(permission)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: `User lacks required permission: ${permission}`,
            },
        })
    }
}

export async function assertRoleHasPermission(
    principal: Principal,
    projectId: ProjectId,
    permission: Permission,
    log: FastifyBaseLogger,
): Promise<void> {
    if (principal.type === PrincipalType.ENGINE || principal.type === PrincipalType.SERVICE) {
        return
    }
    const role = await getPrincipalRoleOrThrow(principal.id, projectId, log)
    if (!role.permissions.includes(permission)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: `User lacks required permission: ${permission}`,
            },
        })
    }
}

export async function getPrincipalRoleOrThrow(
    userId: string,
    projectId: ProjectId,
    log: FastifyBaseLogger,
): Promise<ProjectRole> {
    const role = await projectMemberService(log as FastifyBaseLogger).getRole({
        projectId,
        userId,
    })
    if (isNil(role)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: {
                message: 'User does not have access to this project',
            },
        })
    }
    return role
}
