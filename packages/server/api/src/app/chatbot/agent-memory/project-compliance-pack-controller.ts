import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { projectCompliancePackService } from './project-compliance-pack-service'

/**
 * Phase 3g v5 — per-project pack enablement admin surface.
 *
 *   GET    /                      list enabled + disabled packs
 *   POST   /                      upsert (toggle, set config)
 *   DELETE /:packId               remove the row (reverts to defaults)
 *
 * Mounted under /v1/projects/:projectId/memory-compliance-packs/.
 * The Rust engine reads project_compliance_pack via sqlx on every
 * hook fan-out (30s cache TTL), so changes here propagate in seconds.
 */
export const projectCompliancePackController: FastifyPluginAsyncTypebox = async (app) => {
    app.get('/', ListRoute, async (req) => {
        const platformId = req.principal.platform.id
        const rows = await projectCompliancePackService(req.log).list(
            platformId,
            req.params.projectId,
        )
        return rows.map(rowToWire)
    })

    app.post('/', UpsertRoute, async (req) => {
        const platformId = req.principal.platform.id
        const userId = req.principal.type === PrincipalType.USER ? req.principal.id : null
        const row = await projectCompliancePackService(req.log).upsert({
            platformId,
            projectId: req.params.projectId,
            packId: req.body.packId,
            enabled: req.body.enabled,
            config: req.body.config,
            enabledByUserId: userId,
        })
        return rowToWire(row)
    })

    app.delete('/:packId', DeleteRoute, async (req, reply) => {
        const platformId = req.principal.platform.id
        const removed = await projectCompliancePackService(req.log).remove(
            platformId,
            req.params.projectId,
            req.params.packId,
        )
        if (!removed) return reply.code(404).send({ message: 'pack enablement not found' })
        return reply.code(204).send()
    })
}

function rowToWire(row: {
    id: string
    packId: string
    enabled: boolean
    config: Record<string, unknown>
    enabledByUserId: string | null
    created: string
    updated: string
}) {
    return {
        id: row.id,
        packId: row.packId,
        enabled: row.enabled,
        config: row.config,
        enabledByUserId: row.enabledByUserId,
        created: row.created,
        updated: row.updated,
    }
}

const ListRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-compliance'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List compliance packs enabled (or explicitly disabled) for this project. Packs not in the list use the platform default set.',
    },
}

const UpsertRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-compliance'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Enable, disable, or update the config for a compliance pack in this project. Idempotent: re-posting the same packId updates in place.',
        body: Type.Object({
            packId: Type.String({ minLength: 1, maxLength: 200 }),
            enabled: Type.Boolean(),
            config: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        }),
    },
}

const DeleteRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MEMORY,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['memory-compliance'],
        params: Type.Object({ projectId: ApId, packId: Type.String() }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Remove a per-project pack enablement row. The project then falls back to the platform default set for this pack.',
    },
}
