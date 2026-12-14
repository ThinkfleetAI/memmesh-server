import { IncomingMessage, ServerResponse } from 'node:http'

import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import { ApId, Brain, CreateBrainRequest, isBrainPaid, ListBrainsRequest, ListCatalogRequest, Permission, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, UpdateBrainPricingRequest, UpdateBrainRequest } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { FastifyBaseLogger } from 'fastify'
import { defaultCapabilityRegistry } from '../capability'
import { mcpServerService } from '../mcp/mcp-service'
import { projectService } from '../project/project-service'
import { brainService, ConsumableBrain } from './brain-service'
import { buildProtectedResourceMetadata, replyMcpUnauthorized, resolveMcpBuyer } from './mcp-oauth'

const DEFAULT_LIST_LIMIT = 20

export const brainController: FastifyPluginAsyncTypebox = async (app) => {

    app.post('/', CreateBrainRoute, async (req) => {
        return brainService(req.log).create({ projectId: req.projectId, request: req.body })
    })

    app.get('/', ListBrainsRoute, async (req) => {
        return brainService(req.log).list({
            projectId: req.projectId,
            cursorRequest: req.query.cursor ?? null,
            limit: req.query.limit ?? DEFAULT_LIST_LIMIT,
        })
    })

    // The shared capability library catalog (platform-scoped): the tools a brain
    // can activate in Brain Studio. Static route — declared before /:brainId so
    // it isn't captured as a brainId.
    app.get('/capabilities', CapabilitiesRoute, async () => {
        return defaultCapabilityRegistry.list().map((d) => ({
            ref: d.ref,
            name: d.name,
            description: d.description,
            kind: d.kind,
            costNote: d.costNote,
        }))
    })

    app.get('/:brainId', GetBrainRoute, async (req) => {
        return brainService(req.log).getOneOrThrow({ id: req.params.brainId, projectId: req.projectId })
    })

    app.patch('/:brainId', UpdateBrainRoute, async (req) => {
        return brainService(req.log).update({ id: req.params.brainId, projectId: req.projectId, request: req.body })
    })

    app.delete('/:brainId', DeleteBrainRoute, async (req) => {
        await brainService(req.log).delete({ id: req.params.brainId, projectId: req.projectId })
        return { success: true }
    })

    // Set what the brain costs (MR-14). Its own route rather than a field on
    // PATCH: pricing is money, with its own validation and its own permission story.
    app.put('/:brainId/pricing', SetBrainPricingRoute, async (req) => {
        return brainService(req.log).setPricing({
            id: req.params.brainId,
            projectId: req.projectId,
            request: req.body,
        })
    })

    // Hosted MCP consumption of a brain (MR-11). Authenticated by the caller
    // project's MCP bearer token (not the platform principal), then gated by
    // the brain membership rule (owner or public) before routing tools to the
    // brain's backing memory store.
    //
    // This is the OWNER-shaped path: the caller asserts its project in the URL
    // and proves it with that project's MCP token. Buyers use the MeshKey path
    // (POST /v1/brains/:brainId/mcp-server/http), where identity comes from the
    // key instead — see brainConsumptionController.
    app.post('/:brainId/mcp-server/http', BrainMcpRoute, async (req, reply) => {
        const callerProjectId = req.params.projectId
        const mcp = await mcpServerService(req.log).getPopulatedByProjectId(callerProjectId)
        const authHeader = req.headers['authorization']
        const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null
        if (!match || match[1] !== mcp.token) {
            return reply.status(401).send({ error: 'Unauthorized' })
        }
        const callerPlatformId = await projectService.getPlatformId(callerProjectId)

        // Throws ENTITY_NOT_FOUND (404), AUTHORIZATION (403) if the caller
        // cannot reach this brain, or FEATURE_DISABLED (403) if it's a metered
        // brain the caller hasn't bought.
        const { brain, tenant } = await brainService(req.log).resolveForConsumption({
            brainId: req.params.brainId,
            callerProjectId,
            callerPlatformId,
        })

        await serveBrainOverMcp({ req, reply, brain, tenant, callerProjectId, callerPlatformId })
    })
}

/**
 * The BUYER-facing surfaces (MR-13), mounted outside the project prefix.
 *
 *   GET  /v1/brains/catalog          browse every published brain
 *   GET  /v1/brains/catalog/:brainId one catalog entry
 *   POST /v1/brains/:brainId/mcp-server/http
 *                                    consume it, authenticated by a MeshKey
 *
 * Catalog reads take any authenticated principal — browsing is cross-project by
 * definition, so there is no project to scope to, and what's returned is public
 * by construction. Consumption takes a MeshKey bearer and derives the buyer
 * from the key (runbook §13.4), which is what lets a buyer reach a brain
 * without owning the project that hosts it.
 */
export const brainConsumptionController: FastifyPluginAsyncTypebox = async (app) => {
    // PUBLIC, unauthenticated storefront (MR-14). This is the marketplace as a
    // place you can link to, index, and browse before you have an account —
    // without it there is no top of funnel. Safe because everything it can
    // return is PUBLISHED + PUBLIC by construction and the projection already
    // drops the seller's projectId. Consumption still requires a MeshKey.
    app.get('/public-catalog', PublicCatalogRoute, async (req) => {
        return brainService(req.log).listCatalog({
            cursorRequest: req.query.cursor ?? null,
            limit: Math.min(req.query.limit ?? DEFAULT_LIST_LIMIT, MAX_PUBLIC_LIST_LIMIT),
            domain: req.query.domain,
            search: req.query.search,
        })
    })

    app.get('/public-catalog/:brainId', PublicCatalogBrainRoute, async (req) => {
        return brainService(req.log).getCatalogOneOrThrow({ brainId: req.params.brainId })
    })

    app.get('/catalog', ListCatalogRoute, async (req) => {
        return brainService(req.log).listCatalog({
            cursorRequest: req.query.cursor ?? null,
            limit: req.query.limit ?? DEFAULT_LIST_LIMIT,
            domain: req.query.domain,
            search: req.query.search,
        })
    })

    app.get('/catalog/:brainId', GetCatalogBrainRoute, async (req) => {
        return brainService(req.log).getCatalogOneOrThrow({ brainId: req.params.brainId })
    })

    // OAuth 2.0 Protected Resource Metadata (RFC 9728) for the buyer-facing MCP
    // surface. Unauthenticated by design — this is the discovery document a web
    // MCP client fetches (via the WWW-Authenticate challenge) to learn which
    // authorization server to sign the user in against.
    //
    // The generic document covers the marketplace MCP surface; the brain-scoped
    // variant names one brain's endpoint as its `resource` (the MCP spec keys
    // metadata off the exact resource URL).
    app.get('/.well-known/oauth-protected-resource', ProtectedResourceMetadataRoute, async () => {
        return buildProtectedResourceMetadata('v1/brains/mcp-server/http')
    })

    app.get('/:brainId/.well-known/oauth-protected-resource', ProtectedResourceMetadataForBrainRoute, async (req) => {
        return buildProtectedResourceMetadata(`v1/brains/${req.params.brainId}/mcp-server/http`)
    })

    // The FEDERATION ROUTER (MR-16). No brainId in the path: one MeshKey fans a
    // single memory_search across EVERY brain it is entitled to (owned +
    // purchased + pinned-public), merges the hits, and returns one context.
    //
    // Registered BEFORE `/:brainId/mcp-server/http` so this static path wins the
    // match rather than being read as a brainId of "mcp-server".
    app.post('/mcp-server/http', MeshKeyRouterMcpRoute, async (req, reply) => {
        // Accepts EITHER a MeshKey (programmatic) or a Cognito OAuth token
        // (web connectors), exactly like the per-brain route below. This is the
        // endpoint ChatGPT / Claude web point at, so it has to be able to sign a
        // human in — a MeshKey-only router is unreachable from those clients.
        const buyer = await resolveMcpBuyer(req)
        if (!buyer) {
            await replyMcpUnauthorized(reply, 'v1/brains/.well-known/oauth-protected-resource')
            return
        }

        // Pinned public brains — ?brains=id1,id2 at connect. Non-entitled pins are
        // dropped inside listConsumableForBuyer, not errored here.
        const pinnedBrainIds = parseBrainIds(req.query.brains)
        const brains = await brainService(req.log).listConsumableForBuyer({
            buyer: { projectId: buyer.projectId, platformId: buyer.platformId },
            pinnedBrainIds,
        })

        await serveRouterOverMcp({
            req,
            reply,
            buyer: { projectId: buyer.projectId, platformId: buyer.platformId },
            brains,
        })
    })

    app.post('/:brainId/mcp-server/http', MeshKeyBrainMcpRoute, async (req, reply) => {
        // Accepts EITHER a MeshKey (programmatic, unchanged) or a Cognito OAuth
        // token (web connectors). Unknown, malformed, and revoked credentials
        // are all one 401 — don't leak which — but now with an RFC 9728
        // WWW-Authenticate challenge so MCP clients can discover the auth server.
        const buyer = await resolveMcpBuyer(req)
        if (!buyer) {
            await replyMcpUnauthorized(reply, `v1/brains/${req.params.brainId}/.well-known/oauth-protected-resource`)
            return
        }

        const { brain, tenant } = await brainService(req.log).resolveForConsumption({
            brainId: req.params.brainId,
            callerProjectId: buyer.projectId,
            callerPlatformId: buyer.platformId,
        })

        await serveBrainOverMcp({
            req,
            reply,
            brain,
            tenant,
            callerProjectId: buyer.projectId,
            callerPlatformId: buyer.platformId,
        })
    })
}

/** Shared tail of both consumption paths: build the read-only brain MCP server
 *  and pump the request through it. */
async function serveBrainOverMcp({
    req,
    reply,
    brain,
    tenant,
    callerProjectId,
    callerPlatformId,
}: ServeBrainParams): Promise<void> {
    const { server, cleanup } = await mcpServerService(req.log).buildBrainServer({
        callerProjectId,
        callerPlatformId,
        brainId: brain.id,
        brainExternalId: brain.externalId,
        sellerProjectId: brain.projectId,
        predictEnabled: brain.card?.predictEnabled,
        behaviorsEnabled: brain.card?.behaviorsEnabled,
        brainIsPaid: isBrainPaid(brain.pricingModel),
        // Activated capability tools (enabled unless explicitly disabled).
        answerToolRefs: brain.card?.tools?.filter((t) => t.enabled !== false).map((t) => t.ref),
        tenant,
    })

    await pumpMcpOverHttp({ req, reply, server, cleanup })
}

/** Shared tail of the FEDERATION ROUTER path (MR-16): build the read-only,
 *  multi-brain router server and pump the request through it. */
async function serveRouterOverMcp({ req, reply, buyer, brains }: ServeRouterParams): Promise<void> {
    const { server, cleanup } = await mcpServerService(req.log).buildRouterServer({
        buyer,
        brains,
    })
    await pumpMcpOverHttp({ req, reply, server, cleanup })
}

/** The StreamableHTTP transport tail shared by every hosted MCP surface: wire the
 *  server to a fresh transport, tear both down when the client disconnects, and
 *  pump the request through. */
async function pumpMcpOverHttp({ req, reply, server, cleanup }: PumpMcpParams): Promise<void> {
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    reply.raw.on('close', async () => {
        await transport.close()
        await server.close()
        await cleanup()
    })
    await server.connect(transport)
    await transport.handleRequest(req.raw, reply.raw, req.body)
}

type ServeBrainParams = {
    req: { log: FastifyBaseLogger, raw: IncomingMessage, body: unknown }
    reply: { raw: ServerResponse }
    brain: Brain
    tenant: { platformId: string, projectId: string }
    callerProjectId: string
    callerPlatformId: string
}

type ServeRouterParams = {
    req: { log: FastifyBaseLogger, raw: IncomingMessage, body: unknown }
    reply: { raw: ServerResponse }
    buyer: { projectId: string, platformId: string }
    brains: ConsumableBrain[]
}

type PumpMcpParams = {
    req: { raw: IncomingMessage, body: unknown }
    reply: { raw: ServerResponse }
    server: { connect: (transport: StreamableHTTPServerTransport) => Promise<void>, close: () => Promise<void> }
    cleanup: () => Promise<void>
}

/** Split the ?brains= query string into pinned brain ids. Empty/absent → none. */
function parseBrainIds(raw: string | undefined): string[] {
    if (!raw) {
        return []
    }
    return raw.split(',').map((id) => id.trim()).filter((id) => id.length > 0)
}

// ── Route configs ─────────────────────────────────────────────────────────

const BrainReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_BRAIN,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['brain'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const BrainWriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_BRAIN,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['brain'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const CreateBrainRoute = {
    ...BrainWriteSecurity,
    schema: {
        ...BrainWriteSecurity.schema,
        body: CreateBrainRequest,
    },
}

const ListBrainsRoute = {
    ...BrainReadSecurity,
    schema: {
        ...BrainReadSecurity.schema,
        querystring: ListBrainsRequest,
    },
}

const GetBrainRoute = {
    ...BrainReadSecurity,
    schema: {
        ...BrainReadSecurity.schema,
        params: Type.Object({ projectId: ApId, brainId: ApId }),
    },
}

const CapabilitiesRoute = {
    ...BrainReadSecurity,
    schema: {
        ...BrainReadSecurity.schema,
        response: {
            200: Type.Array(Type.Object({
                ref: Type.String(),
                name: Type.String(),
                description: Type.String(),
                kind: Type.String(),
                costNote: Type.String(),
            })),
        },
    },
}

const UpdateBrainRoute = {
    ...BrainWriteSecurity,
    schema: {
        ...BrainWriteSecurity.schema,
        params: Type.Object({ projectId: ApId, brainId: ApId }),
        body: UpdateBrainRequest,
    },
}

const DeleteBrainRoute = {
    ...BrainWriteSecurity,
    schema: {
        ...BrainWriteSecurity.schema,
        params: Type.Object({ projectId: ApId, brainId: ApId }),
    },
}

// Consumption route: no platform-principal security — authenticated by the
// caller project's MCP bearer token inside the handler (mirrors the hosted
// mcp-server /http route).
const BrainMcpRoute = {
    // Self-authenticating: the handler verifies the bearer itself (MCP token /
    // MeshKey / OAuth access token) and returns 401 on failure. Declared
    // explicitly public so the authorization middleware (fail closed) lets the
    // request reach that check.
    config: { security: securityAccess.public() },
    schema: {
        tags: ['brain'],
        params: Type.Object({ projectId: ApId, brainId: ApId }),
        body: Type.Optional(Type.Unknown()),
    },
}

// ── Buyer-facing route configs (MR-13) ────────────────────────────────────

// Catalog browse is cross-project, so it can't be project-scoped: any
// authenticated principal may read it, and everything it returns is public by
// construction (PUBLISHED + PUBLIC only).
const CatalogReadSecurity = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['brain-catalog'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const ListCatalogRoute = {
    ...CatalogReadSecurity,
    schema: {
        ...CatalogReadSecurity.schema,
        description: 'Browse the public brain catalog',
        querystring: ListCatalogRequest,
    },
}

const GetCatalogBrainRoute = {
    ...CatalogReadSecurity,
    schema: {
        ...CatalogReadSecurity.schema,
        description: 'Get one public catalog entry',
        params: Type.Object({ brainId: ApId }),
    },
}

// The unauthenticated storefront. Rate-limited by the global limiter; the
// response is public data only. Capped harder than the authed list so an
// anonymous crawler can't ask for 10k rows a page.
const MAX_PUBLIC_LIST_LIMIT = 50

const PublicCatalogRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['brain-catalog'],
        description: 'Browse the public brain catalog (no authentication required)',
        querystring: ListCatalogRequest,
    },
}

const PublicCatalogBrainRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['brain-catalog'],
        description: 'Get one public catalog entry (no authentication required)',
        params: Type.Object({ brainId: ApId }),
    },
}

const SetBrainPricingRoute = {
    ...BrainWriteSecurity,
    schema: {
        ...BrainWriteSecurity.schema,
        description: 'Set the brain\'s pricing (free, metered, subscription, or hybrid)',
        params: Type.Object({ projectId: ApId, brainId: ApId }),
        body: UpdateBrainPricingRequest,
    },
}

// MeshKey OR OAuth consumption: no platform principal at all — the buyer is
// resolved from the bearer inside the handler (MeshKey per runbook §13.4, or a
// Cognito OAuth token for web MCP connectors — see resolveMcpBuyer).
const MeshKeyBrainMcpRoute = {
    // Self-authenticating: the handler verifies the bearer itself (MCP token /
    // MeshKey / OAuth access token) and returns 401 on failure. Declared
    // explicitly public so the authorization middleware (fail closed) lets the
    // request reach that check.
    config: { security: securityAccess.public() },
    schema: {
        tags: ['brain-catalog'],
        description: 'Consume a brain over MCP, authenticated by a MeshKey or a Cognito OAuth token',
        params: Type.Object({ brainId: ApId }),
        body: Type.Optional(Type.Unknown()),
    },
}

// RFC 9728 discovery documents. Public: no credential, so a web MCP client can
// read them before it has a token. The generic one describes the marketplace
// MCP surface; the brain-scoped one names a single brain's endpoint.
const ProtectedResourceMetadataRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['brain-catalog'],
        description: 'OAuth 2.0 Protected Resource Metadata (RFC 9728) for the marketplace MCP surface',
    },
}

const ProtectedResourceMetadataForBrainRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['brain-catalog'],
        description: 'OAuth 2.0 Protected Resource Metadata (RFC 9728) for a single brain\'s MCP endpoint',
        params: Type.Object({ brainId: ApId }),
    },
}

// Federation router (MR-16): same MeshKey auth as MeshKeyBrainMcpRoute, but no
// brainId — the entitled set is derived from the key. ?brains= pins public brains.
const MeshKeyRouterMcpRoute = {
    // Self-authenticating: the handler verifies the bearer itself (MCP token /
    // MeshKey / OAuth access token) and returns 401 on failure. Declared
    // explicitly public so the authorization middleware (fail closed) lets the
    // request reach that check.
    config: { security: securityAccess.public() },
    schema: {
        tags: ['brain-catalog'],
        description: 'Federated brain consumption over MCP — one MeshKey, every entitled brain (owned + purchased + pinned-public)',
        querystring: Type.Object({ brains: Type.Optional(Type.String()) }),
        body: Type.Optional(Type.Unknown()),
    },
}
