import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import { AddMcpExternalServerRequest, ApId, McpProtocol, Permission, PopulatedMcpServer, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, UpdateMcpExternalServerRequest, UpdateMcpServerRequest } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { mcpExternalServerService } from './mcp-external-server-service'
import { mcpServerService } from './mcp-service'
import { projectService } from '../project/project-service'
import { platformService } from '../platform/platform.service'

export const mcpServerController: FastifyPluginAsyncTypebox = async (app) => {

    app.get('/', GetMcpRequest, async (req) => {
        return mcpServerService(req.log).getPopulatedByProjectId(req.projectId)
    })

    app.post('/', UpdateMcpRequest, async (req) => {
        const { status } = req.body
        return mcpServerService(req.log).update({ projectId: req.projectId, status })
    })

    app.post('/rotate', RotateTokenRequest, async (req) => {
        return mcpServerService(req.log).rotateToken({ projectId: req.projectId })
    })

    app.post('/http', StreamableHttpRoute, async (req, reply) => {
        const mcp = await mcpServerService(req.log).getPopulatedByProjectId(req.params.projectId)
        const authHeader = req.headers['authorization']
        if (!validateAuthorizationHeader(authHeader, mcp)) {
            return reply.status(401).send({ error: 'Unauthorized' })
        }
        // This route self-authenticates by MCP token and establishes no
        // principal, so the module's platformMustHaveFeatureEnabled preHandler
        // skips it — enforce the same `mcpEnabled` gate here, resolving the
        // platform from the project (as buildServer already does downstream).
        const project = await projectService.getOneOrThrow(mcp.projectId)
        const platform = await platformService.getOneWithPlanOrThrow(project.platformId)
        if (!platform.plan.mcpEnabled) {
            return reply.status(403).send({ error: 'MCP is not enabled for this platform' })
        }
        const { server, cleanup } = await mcpServerService(req.log).buildServer({ mcp })

        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })

        reply.raw.on('close', async () => {
            await transport.close()
            await server.close()
            await cleanup()
        })

        await server.connect(transport)
        await transport.handleRequest(req.raw, reply.raw, req.body)
    })

    // External MCP servers — user-registered remote MCPs that get proxied
    app.get('/external-servers', ExternalServerReadRoute, async (req) => {
        const mcp = await mcpServerService(req.log).getByProjectId(req.projectId)
        return mcpExternalServerService(req.log).list(mcp.id)
    })

    app.post('/external-servers', AddExternalServerRoute, async (req) => {
        const mcp = await mcpServerService(req.log).getByProjectId(req.projectId)
        return mcpExternalServerService(req.log).add({
            mcpServerId: mcp.id,
            projectId: req.projectId,
            request: req.body,
        })
    })

    app.patch('/external-servers/:serverId', UpdateExternalServerRoute, async (req) => {
        return mcpExternalServerService(req.log).update({
            id: req.params.serverId,
            request: req.body,
        })
    })

    app.delete('/external-servers/:serverId', DeleteExternalServerRoute, async (req) => {
        return mcpExternalServerService(req.log).remove(req.params.serverId)
    })
}

function validateAuthorizationHeader(authHeader: string | undefined, mcp: PopulatedMcpServer): boolean {
    if (!authHeader || typeof authHeader !== 'string') return false
    const match = authHeader.match(/^Bearer\s+(.+)$/i)
    if (!match) return false
    return match[1] === mcp.token
}

// ── Route configs ─────────────────────────────────────────────────────────

const McpReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_MCP,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['mcp'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const McpWriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_MCP,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['mcp'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const GetMcpRequest = McpReadSecurity

const UpdateMcpRequest = {
    ...McpWriteSecurity,
    schema: {
        ...McpWriteSecurity.schema,
        body: UpdateMcpServerRequest,
    },
}

const RotateTokenRequest = McpWriteSecurity

const StreamableHttpRoute = {
    // Self-authenticating: the handler verifies the bearer itself (MCP token /
    // MeshKey / OAuth access token) and returns 401 on failure. Declared
    // explicitly public so the authorization middleware (fail closed) lets the
    // request reach that check.
    config: { security: securityAccess.public() },
    schema: {
        tags: ['mcp'],
        params: Type.Object({ projectId: ApId }),
        body: Type.Optional(Type.Unknown()),
    },
}

const ExternalServerReadRoute = McpReadSecurity

const AddExternalServerRoute = {
    ...McpWriteSecurity,
    schema: {
        ...McpWriteSecurity.schema,
        body: AddMcpExternalServerRequest,
    },
}

const UpdateExternalServerRoute = {
    ...McpWriteSecurity,
    schema: {
        ...McpWriteSecurity.schema,
        params: Type.Object({ projectId: ApId, serverId: ApId }),
        body: UpdateMcpExternalServerRequest,
    },
}

const DeleteExternalServerRoute = {
    ...McpWriteSecurity,
    schema: {
        ...McpWriteSecurity.schema,
        params: Type.Object({ projectId: ApId, serverId: ApId }),
    },
}
