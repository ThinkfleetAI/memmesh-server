import { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox'
import { mcpOAuthController } from './mcp-oauth-controller'
import { oauthClientController } from './oauth-client-controller'

/**
 * The authorization-server routes are mounted at the ROOT, with no prefix:
 * RFC 8414 requires the metadata document to sit at
 * `/.well-known/oauth-authorization-server` on the issuer origin, so the
 * controller spells its paths out in full rather than inheriting a `/v1`
 * prefix. See mcp-oauth-controller.ts for why the server exists at all.
 *
 * Client management is a normal admin API and gets a normal prefix.
 */
export const mcpOAuthModule: FastifyPluginAsyncTypebox = async (app) => {
    await app.register(mcpOAuthController)
    await app.register(oauthClientController, { prefix: '/v1/oauth-clients' })
}
