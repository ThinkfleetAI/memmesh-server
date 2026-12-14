import { ActivepiecesError, ErrorCode, isNil, permissionsForScopes, Permission, Principal, PrincipalType, ProjectId, ServicePrincipal } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { projectMemberService } from '../project-members/project-member.service'
import { floByteApiKeyService } from '../flobyte/api-keys/api-key.service'

/**
 * Feature flag: AP_RBAC_ENABLED
 * When 'false' or unset, RBAC is a no-op (original behavior).
 * When 'true', full permission enforcement is active.
 *
 * AP_API_KEY_SCOPING_ENABLED
 * When 'false' or unset, API key scoping is a no-op.
 * When 'true', API key permissions and projectIds are enforced.
 */
function isRbacEnabled(): boolean {
    return process.env.AP_RBAC_ENABLED === 'true'
}

function isApiKeyScopingEnabled(): boolean {
    return process.env.AP_API_KEY_SCOPING_ENABLED === 'true'
}

type AssertAccessArgs = {
    principal: Principal
    permission: Permission | undefined
    projectId: ProjectId
}

type AssertFlowPermissionArgs = {
    principal: Principal
    projectId: ProjectId
    permission: Permission
}

/**
 * Role-based access control service.
 * Controlled by AP_RBAC_ENABLED feature flag.
 * When disabled (default), all access is granted — matching original open-source behavior.
 */
export const rbacService = (log: FastifyBaseLogger) => ({
    async assertPrinicpalAccessToProject(args: AssertAccessArgs): Promise<void> {
        const { principal, permission, projectId } = args

        // Engine principals always bypass RBAC
        if (principal.type === PrincipalType.ENGINE) {
            return
        }

        // Service principals (API keys) — check scoped permissions if enabled
        if (principal.type === PrincipalType.SERVICE) {
            if (isApiKeyScopingEnabled()) {
                await assertApiKeyAccess(principal as ServicePrincipal, permission, projectId)
            }
            return
        }

        // Feature flag gate — when disabled, allow all (original no-op behavior)
        if (!isRbacEnabled()) {
            return
        }

        if (principal.type !== PrincipalType.USER) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'Principal type not allowed for project access',
                },
            })
        }

        const role = await projectMemberService(log).getRole({
            projectId,
            userId: principal.id,
        })

        if (isNil(role)) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'User does not have access to this project',
                },
            })
        }

        // If no specific permission is required, just having a role is enough
        if (isNil(permission)) {
            return
        }

        if (!role.permissions.includes(permission)) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: `User lacks required permission: ${permission}`,
                },
            })
        }
    },

    async assertUserHasPermissionToFlow(args: AssertFlowPermissionArgs): Promise<void> {
        const { principal, projectId, permission } = args
        await rbacService(log).assertPrinicpalAccessToProject({
            principal,
            permission,
            projectId,
        })
    },
})

/**
 * Check scoped API key access.
 * If the API key has `projectIds`, the target project must be in the list.
 * If the API key has `permissions`, the required permission must be in the list.
 * Empty/undefined arrays mean full access (backward compatible).
 */
async function assertApiKeyAccess(
    principal: ServicePrincipal,
    permission: Permission | undefined,
    projectId: ProjectId,
): Promise<void> {
    const apiKeyRecord = await floByteApiKeyService.getByIdOrNull(principal.id)
    if (isNil(apiKeyRecord)) {
        // Key not found in flobyte table — may be a legacy/core key, allow through
        return
    }

    // Check project scope
    if (!isNil(apiKeyRecord.projectIds) && apiKeyRecord.projectIds.length > 0) {
        if (!apiKeyRecord.projectIds.includes(projectId)) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: 'API key does not have access to this project',
                },
            })
        }
    }

    // Check permission scope. Keys store public scope strings (e.g. 'memory:read'),
    // but route guards require a `Permission` enum value (e.g. READ_MEMORY). Expand
    // the stored scopes into the Permission set they grant before checking, otherwise
    // every scoped key would fail here. Empty scope array = full access (handled above).
    if (!isNil(permission) && !isNil(apiKeyRecord.permissions) && apiKeyRecord.permissions.length > 0) {
        const grantedPermissions = permissionsForScopes(apiKeyRecord.permissions)
        if (!grantedPermissions.includes(permission)) {
            throw new ActivepiecesError({
                code: ErrorCode.AUTHORIZATION,
                params: {
                    message: `API key lacks required permission: ${permission}`,
                },
            })
        }
    }
}
