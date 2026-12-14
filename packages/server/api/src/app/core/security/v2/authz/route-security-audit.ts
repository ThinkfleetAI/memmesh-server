import { securityAccess } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { FastifyInstance, RouteOptions } from 'fastify'

/**
 * Fail-closed route security.
 *
 * Every route must declare `config.security`. A route that declares nothing is
 * rejected with a 500 by the authorization middleware (it used to be treated as
 * PUBLIC, so forgetting the config silently published the route). Routes that
 * really are public say so with `securityAccess.public()`.
 *
 * The only exception is routes registered by third-party plugins, which cannot
 * carry our config. Those are listed here explicitly, each with the reason it
 * is safe to treat as public, and get the explicit public marker stamped on at
 * registration time.
 */
const THIRD_PARTY_PUBLIC_ROUTES: { matches: (methods: string[], url: string) => boolean, reason: string }[] = [
    {
        // fastify-favicon
        matches: (_methods, url) => url === '/favicon.ico',
        reason: 'static favicon',
    },
    {
        // @fastify/cors preflight handler (`OPTIONS *`). It only answers CORS
        // preflights and never reaches application handlers.
        matches: (methods, url) => url === '*' && methods.every((m) => m === 'OPTIONS'),
        reason: 'CORS preflight',
    },
    {
        // @bull-board — mounted under QUEUE_BASE_PATH ('/ui') and guarded by its
        // own HTTP basic-auth onRequest hook (workers/queue/redis-bullboard.ts).
        matches: (_methods, url) => url === '/ui' || url.startsWith('/ui/'),
        reason: 'bull-board UI, guarded by its own basic auth',
    },
]

const missing = new Set<string>()

export const routeSecurityAudit = {
    /**
     * Must be registered before any route so every route passes through it.
     */
    register(app: FastifyInstance): void {
        app.addHook('onRoute', (routeOptions: RouteOptions) => {
            const config = (routeOptions.config ?? {}) as { security?: unknown }
            if (!isNil(config.security)) {
                return
            }
            const methods = Array.isArray(routeOptions.method) ? routeOptions.method : [routeOptions.method]
            if (THIRD_PARTY_PUBLIC_ROUTES.some((r) => r.matches(methods, routeOptions.url))) {
                routeOptions.config = { ...config, security: securityAccess.public() } as RouteOptions['config']
                return
            }
            for (const method of methods) {
                missing.add(`${method} ${routeOptions.url}`)
            }
        })
        app.addHook('onReady', async () => {
            if (missing.size > 0) {
                app.log.error({ routes: [...missing].sort() }, '[RouteSecurity] routes registered WITHOUT config.security — every request to them is rejected with 500 until they declare one')
            }
        })
    },
    routesMissingSecurity(): string[] {
        return [...missing].sort()
    },
}
