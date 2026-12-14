import { Principal, PrincipalType } from '@activepieces/shared'
import { projectService } from '../../project/project-service'

/**
 * Resolves the actual userId from any principal type.
 *
 * - USER principals: principal.id IS the userId.
 * - SERVICE principals (API keys): principal.id is the API key record ID.
 *   We resolve to the user who created the API key (createdByUserId),
 *   falling back to the project owner for legacy keys.
 * - Other principals: returns principal.id as-is.
 */
export async function resolveUserId(principal: Principal, projectId: string): Promise<string> {
    if (principal.type === PrincipalType.USER) {
        return principal.id
    }
    if (principal.type === PrincipalType.SERVICE && principal.createdByUserId) {
        return principal.createdByUserId
    }
    // Fallback for legacy API keys without createdByUserId
    const project = await projectService.getOne(projectId)
    if (project) {
        return project.ownerId
    }
    return principal.id
}
