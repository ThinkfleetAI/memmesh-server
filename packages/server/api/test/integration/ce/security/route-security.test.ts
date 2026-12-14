import { FastifyInstance } from 'fastify'
import { routeSecurityAudit } from '../../../../src/app/core/security/v2/authz/route-security-audit'
import { initializeDatabase } from '../../../../src/app/database'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { setupServer } from '../../../../src/app/server'

/**
 * Fail-closed route security. Every route must declare `config.security`
 * (public routes use `securityAccess.public()`); a route without one is
 * rejected with 500 rather than served as public.
 *
 * Boot with FLOW_CANVAS_ENABLED=true to also cover the gated flow modules.
 */
let app: FastifyInstance | null = null

beforeAll(async () => {
    await initializeDatabase({ runMigrations: false })
    app = await setupServer()
    await app.ready()
})

afterAll(async () => {
    await databaseConnection().destroy()
    await app?.close()
})

describe('route security', () => {
    it('every registered route declares config.security', () => {
        expect(routeSecurityAudit.routesMissingSecurity()).toEqual([])
    })

    it('/lattice/metrics is disabled without a scrape token and requires it when set', async () => {
        delete process.env.AP_LATTICE_METRICS_TOKEN
        expect((await app!.inject({ method: 'GET', url: '/lattice/metrics' })).statusCode).toBe(404)

        process.env.AP_LATTICE_METRICS_TOKEN = 'scrape-token-for-test'
        try {
            expect((await app!.inject({ method: 'GET', url: '/lattice/metrics' })).statusCode).toBe(401)
            expect((await app!.inject({ method: 'GET', url: '/lattice/metrics', headers: { authorization: 'Bearer wrong' } })).statusCode).toBe(401)
            const ok = await app!.inject({ method: 'GET', url: '/lattice/metrics', headers: { authorization: 'Bearer scrape-token-for-test' } })
            expect(ok.statusCode).toBe(200)
        }
        finally {
            delete process.env.AP_LATTICE_METRICS_TOKEN
        }
    })

    it('/redirect does not reflect script-breaking input', async () => {
        const res = await app!.inject({ method: 'GET', url: "/redirect?code=x');alert(1);//</script><script>alert(2)</script>" })
        expect(res.statusCode).toBe(200)
        // The value stays inside a double-quoted JSON string literal...
        expect(res.body).toContain(`'code': "x');alert(1);//\\u003c/script>\\u003cscript>alert(2)\\u003c/script>"`)
        // ...and cannot close the script element.
        expect(res.body).not.toContain('</script><script>')
        expect(res.body.match(/<\/script>/g)).toHaveLength(1)
    })

    it('health stays public', async () => {
        const res = await app!.inject({ method: 'GET', url: '/v1/health' })
        expect(res.statusCode).not.toBe(401)
        expect(res.statusCode).not.toBe(403)
        expect(res.statusCode).not.toBe(500)
    })
})
