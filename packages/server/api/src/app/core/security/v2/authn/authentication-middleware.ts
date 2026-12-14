import { RouteKind } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { FastifyRequest } from 'fastify'
import { readSessionCookie } from '../../../../authentication/session-cookie'
import { authenticateOrThrow } from './authenticate'

/**
 * Resolve the bearer-style Authorization header. Prefers the explicit
 * `Authorization: Bearer <token>` header (used by CLI / API clients). Falls
 * back to the `ap_session` HttpOnly cookie (used by the three browser apps
 * at *.thinkfleet.ai).
 */
function resolveAuthHeader(request: FastifyRequest): string | null {
    const authHeader = request.headers['authorization']
    if (!isNil(authHeader) && (Array.isArray(authHeader) ? authHeader[0] : authHeader).length > 0) {
        return Array.isArray(authHeader) ? authHeader[0] : authHeader
    }
    const cookieToken = readSessionCookie(request.headers['cookie'])
    if (cookieToken) return `Bearer ${cookieToken}`
    return null
}

export const authenticationMiddleware = async (request: FastifyRequest): Promise<void> => {
    const security = request.routeOptions.config?.security
    // A route with no security config is rejected (500) by the authorization
    // middleware that runs next — nothing to authenticate here.
    if (isNil(security)) {
        return
    }
    if (security.kind === RouteKind.PUBLIC) {
        // For public routes, still try to parse the JWT if present so that
        // optional-auth endpoints (e.g. /v1/flags) can read the principal.
        const authHeader = resolveAuthHeader(request)
        if (!isNil(authHeader)) {
            try {
                request.principal = await authenticateOrThrow(authHeader)
            }
            catch {
                // Ignore auth errors on public routes — the route doesn't require auth
            }
        }
        return
    }

    const principal = await authenticateOrThrow(resolveAuthHeader(request))
    request.principal = principal
}
