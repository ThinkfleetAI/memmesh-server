import {
    ProjectResourceType,
    securityAccess,
} from '@activepieces/server-shared'
import {
    ApId,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import {
    FastifyPluginAsyncTypebox,
    Type,
} from '@fastify/type-provider-typebox'
import { autoBrainService } from './auto-brain-service'

/**
 * Auto-learned brains controller (issue #181).
 *
 * Manual trigger for the same build the nightly MEMORY_AUTO_BRAIN_TICK runs, so
 * an operator can build/refresh a project's DRAFT learned brain on demand
 * without waiting for the tick. Steward-tier (MANAGE_MEMORY_POLICY) because it
 * mutates the memory store (writes induced reasoning items) and the brain
 * catalog — same tier as consolidate/dedup.
 *
 * Mounted at: /v1/projects/:projectId/auto-brain
 */
export const autoBrainController: FastifyPluginAsyncTypebox = async (app) => {
    // POST /build — induce reasoning from this project's memory and
    // create/update its ONE DRAFT learned brain. Never publishes.
    app.post('/build', BuildRoute, async (req) => {
        return autoBrainService(req.log).buildForProject({
            projectId: req.projectId,
            platformId: req.principal.platform.id,
            induceCount: req.body.induceCount,
            force: req.body.force,
        })
    })
}

const BuildRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.MANAGE_MEMORY_POLICY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['auto-brain'],
        description:
            "Induce reasoning memories from this project's own memory and create/update its ONE DRAFT learned brain (issue #181). Idempotent: skips the LLM pass when a fresh batch already exists unless `force` is set. Never publishes — the brain stays DRAFT + PRIVATE for human review.",
        params: Type.Object({ projectId: ApId }),
        body: Type.Object({
            induceCount: Type.Optional(Type.Number({ minimum: 1, maximum: 30 })),
            force: Type.Optional(Type.Boolean()),
        }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}
