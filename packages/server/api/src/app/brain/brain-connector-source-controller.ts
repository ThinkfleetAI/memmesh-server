import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import { ApId, BrainConnectorSource, CreateConnectorSourceRequest, Permission, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { brainConnectorSourceService } from './brain-connector-source-service'

/**
 * Live-brain connector sources (§11.4). Mounted under the project's brains
 * prefix: /v1/projects/:projectId/brains/:brainId/sources. A source is a
 * declarative http|mcp pull config; `refresh` runs it once and ingests.
 */
export const brainConnectorSourceController: FastifyPluginAsyncTypebox = async (app) => {
    const write = { security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.WRITE_BRAIN, { type: ProjectResourceType.PARAM }) }
    const read = { security: securityAccess.project([PrincipalType.USER, PrincipalType.SERVICE], Permission.READ_BRAIN, { type: ProjectResourceType.PARAM }) }

    app.post('/:brainId/sources', {
        config: write,
        schema: {
            tags: ['brain-connector'],
            params: Type.Object({ projectId: ApId, brainId: ApId }),
            body: CreateConnectorSourceRequest,
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            response: { 200: BrainConnectorSource },
        },
    }, async (req) => {
        return brainConnectorSourceService(req.log).create({ projectId: req.projectId, brainId: req.params.brainId, request: req.body })
    })

    app.get('/:brainId/sources', {
        config: read,
        schema: {
            tags: ['brain-connector'],
            params: Type.Object({ projectId: ApId, brainId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
            response: { 200: Type.Array(BrainConnectorSource) },
        },
    }, async (req) => {
        return brainConnectorSourceService(req.log).list({ projectId: req.projectId, brainId: req.params.brainId })
    })

    app.delete('/:brainId/sources/:sourceId', {
        config: write,
        schema: {
            tags: ['brain-connector'],
            params: Type.Object({ projectId: ApId, brainId: ApId, sourceId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        await brainConnectorSourceService(req.log).delete({ projectId: req.projectId, id: req.params.sourceId })
        return { deleted: true }
    })

    // Run the source once now and ingest into the brain.
    app.post('/:brainId/sources/:sourceId/refresh', {
        config: write,
        schema: {
            tags: ['brain-connector'],
            params: Type.Object({ projectId: ApId, brainId: ApId, sourceId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        return brainConnectorSourceService(req.log).refresh({
            projectId: req.projectId,
            platformId: req.principal.platform.id,
            id: req.params.sourceId,
        })
    })
}
