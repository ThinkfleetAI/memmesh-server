import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyReply } from 'fastify'
import { oidcAuthnProvider } from '../authentication/oidc-authn-provider'
import { userIdentityService } from '../authentication/user-identity/user-identity-service'
import { domainHelper } from '../helper/domain-helper'
import { meshKeyService } from '../mesh-key/mesh-key-service'
import { oauthAuthorizationService } from '../mcp-oauth/oauth-authorization-service'
import { projectService } from '../project/project-service'
import { userService } from '../user/user-service'

/**
 * Multi-credential authentication for the hosted brain / router MCP endpoints.
 *
 * The MCP surfaces accept any of three bearer credentials:
 *
 *   1. A MeshKey (`mk_…`) — the programmatic path, unchanged. Kept byte-for-byte
 *      so existing marketplace clients keep working.
 *   2. A MemMesh OAuth access token (`mmt_…`) — what a web MCP client (Claude,
 *      ChatGPT, Grok) holds after signing a human in through our own
 *      authorization server in `mcp-oauth/`.
 *   3. A Cognito JWT — the legacy path from before we issued our own tokens.
 *      Retained so connectors set up against the old shim keep working; new
 *      connections take path 2.
 *
 * The first two are prefix-gated, so an unrecognised credential costs two string
 * comparisons rather than a JWKS fetch. All three resolve to the same
 * `{ projectId, platformId }` shape, so the routes stay identical downstream.
 */

export type McpBuyer = {
    projectId: string
    platformId: string
}

type BearerRequest = {
    headers: Record<string, string | string[] | undefined>
    log: FastifyBaseLogger
}

/** Pull the raw token out of an `Authorization: Bearer <token>` header. */
function extractBearer(headers: BearerRequest['headers']): string | null {
    const authHeader = headers['authorization']
    const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null
    return match ? match[1] : null
}

/**
 * Resolve the presented bearer to a buyer, accepting EITHER a MeshKey or a
 * Cognito OAuth token. Returns null when neither credential resolves — the
 * caller turns that into a 401 (with an OAuth challenge) without leaking which
 * of the two paths failed.
 */
export async function resolveMcpBuyer(req: BearerRequest): Promise<McpBuyer | null> {
    const token = extractBearer(req.headers)
    if (isNil(token)) {
        return null
    }

    // 1. MeshKey path — unchanged. `resolve` is prefix-gated (`mk_`), so any
    //    other credential costs one cheap string check here and no DB hit
    //    before we fall through.
    const meshBuyer = await meshKeyService(req.log).resolve(token)
    if (meshBuyer) {
        return { projectId: meshBuyer.projectId, platformId: meshBuyer.platformId }
    }

    // 2. MemMesh's own OAuth access token (`mmt_`) — what web MCP clients hold
    //    after the handshake in `mcp-oauth/`. Also prefix-gated, and resolved by
    //    hash lookup like a MeshKey, so revoking a client kills its live tokens
    //    immediately rather than waiting out an expiry.
    const oauthBuyer = await oauthAuthorizationService(req.log).resolveAccessToken(token)
    if (oauthBuyer) {
        return oauthBuyer
    }

    // 3. Legacy path — verify the token as a Cognito JWT, then map the Cognito
    //    identity to a MemMesh buyer. Only attempted when OIDC is configured.
    if (!oidcAuthnProvider.isConfigured()) {
        return null
    }
    try {
        const claims = await oidcAuthnProvider.verifyResourceToken(token)
        // Access tokens don't carry email; fall back to the userinfo endpoint.
        const email = claims.email ?? (await oidcAuthnProvider.fetchUserInfoEmail(token) ?? undefined)
        if (isNil(email)) {
            return null
        }
        return await resolveBuyerByEmail(req.log, email)
    }
    catch (err) {
        req.log.debug({ err }, 'MCP OAuth token verification failed')
        return null
    }
}

/**
 * Map a verified Cognito identity (by email) to its default MemMesh buyer,
 * mirroring how app login resolves a user's default project
 * (authentication-utils.getProjectAndToken → projectService default project).
 * Returns null if the email has no MemMesh identity / user / project yet — we
 * do NOT auto-provision from an MCP request.
 */
export async function resolveIdentityByEmail(log: FastifyBaseLogger, email: string): Promise<{ projectId: string, platformId: string, userId: string } | null> {
    const identity = await userIdentityService(log).getIdentityByEmail(email)
    if (isNil(identity)) {
        return null
    }
    const users = await userService.getByIdentityId({ identityId: identity.id })
    const user = users[0]
    if (isNil(user) || isNil(user.platformId)) {
        return null
    }
    try {
        const project = await projectService.getUserProjectOrThrow(user.id)
        return { projectId: project.id, platformId: user.platformId, userId: user.id }
    }
    catch {
        // No reachable project for this user — treat as an unresolved buyer.
        return null
    }
}

async function resolveBuyerByEmail(log: FastifyBaseLogger, email: string): Promise<McpBuyer | null> {
    const resolved = await resolveIdentityByEmail(log, email)
    return isNil(resolved) ? null : { projectId: resolved.projectId, platformId: resolved.platformId }
}

/**
 * OAuth 2.0 Protected Resource Metadata (RFC 9728).
 *
 * `authorization_servers` names OUR OWN origin, not Cognito's. Cognito is still
 * the identity provider and still signs every token, but it publishes no
 * Dynamic Client Registration endpoint, so a web MCP client that discovered it
 * directly would have no way to register itself and would stop there. The shim
 * in `mcp-oauth/mcp-oauth-controller.ts` stands up the RFC 8414 metadata, the
 * RFC 7591 `/register` endpoint, and the authorize/token proxies that make the
 * handshake complete.
 *
 * No `client_id` hint is advertised any more: clients register themselves
 * against our `/register` endpoint and get their own id, so naming a shared
 * upstream client here would point them at a credential that no longer means
 * anything to us.
 */
export type ProtectedResourceMetadata = {
    resource: string
    authorization_servers: string[]
    bearer_methods_supported: string[]
    scopes_supported: string[]
}

export async function buildProtectedResourceMetadata(resourceApiPath: string): Promise<ProtectedResourceMetadata> {
    const { issuer, scopes } = oidcAuthnProvider.getResourceServerMetadata()
    // Our authorization server still needs an IdP behind it to authenticate the
    // human — with OIDC unconfigured, advertise no authorization server rather
    // than pointing clients at endpoints that would fail halfway through.
    const authorizationServers = isNil(issuer)
        ? []
        : [(await domainHelper.getPublicUrl({ path: '' })).replace(/\/$/, '')]
    return {
        resource: await domainHelper.getPublicApiUrl({ path: resourceApiPath }),
        authorization_servers: authorizationServers,
        bearer_methods_supported: ['header'],
        scopes_supported: scopes,
    }
}

/**
 * Respond 401 to an MCP request whose credential didn't resolve, attaching the
 * RFC 9728 `WWW-Authenticate` challenge so an MCP client can discover the
 * authorization server via the resource-metadata document. The body keeps the
 * existing `{ error: 'Unauthorized' }` shape.
 *
 * @param resourceMetadataApiPath API-relative path (no leading `/api`) of the
 *   `.well-known/oauth-protected-resource` document for this resource.
 */
export async function replyMcpUnauthorized(reply: FastifyReply, resourceMetadataApiPath: string): Promise<void> {
    const metadataUrl = await domainHelper.getPublicApiUrl({ path: resourceMetadataApiPath })
    await reply
        .header('WWW-Authenticate', `Bearer resource_metadata="${metadataUrl}"`)
        .status(401)
        .send({ error: 'Unauthorized' })
}
