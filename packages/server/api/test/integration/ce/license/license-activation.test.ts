import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'

import { initializeDatabase } from '../../../../src/app/database'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { licenseKeyService } from '../../../../src/app/license/license-key-service'
import { licenseSigningService } from '../../../../src/app/license/license-signing-service'
import { setupServer } from '../../../../src/app/server'

/**
 * The account → key → offline-entitlement round trip.
 *
 * These four things are what make the local binary work:
 *
 *   1. registration creates a free account and mints a code, without the
 *      caller having an account to authenticate with;
 *   2. activation turns that code into a JWT the engine can verify offline;
 *   3. refresh re-issues by `jti`, so entitlement changes propagate;
 *   4. a revoked `jti` is refused, so revocation propagates too.
 *
 * `AP_MEMORY_ACTIVATION_CODE_IN_RESPONSE` is set here because the test has no
 * mailbox to read. In production the code only ever arrives by email, and
 * that round trip is what proves the address belongs to the registrant.
 */

let app: FastifyInstance | null = null

beforeAll(async () => {
    process.env.AP_MEMORY_ACTIVATION_CODE_IN_RESPONSE = 'true'
    await initializeDatabase({ runMigrations: false })
    app = await setupServer()
})

beforeEach(async () => {
    await databaseConnection().getRepository('engine_telemetry_event').createQueryBuilder().delete().execute()
    await databaseConnection().getRepository('license_activation_code').createQueryBuilder().delete().execute()
    await databaseConnection().getRepository('license_key').createQueryBuilder().delete().execute()
    await databaseConnection().getRepository('flag').createQueryBuilder().delete().execute()
    await databaseConnection().getRepository('project').createQueryBuilder().delete().execute()
    await databaseConnection().getRepository('platform').createQueryBuilder().delete().execute()
    await databaseConnection().getRepository('user').createQueryBuilder().delete().execute()
})

afterAll(async () => {
    delete process.env.AP_MEMORY_ACTIVATION_CODE_IN_RESPONSE
    await databaseConnection().destroy()
    await app?.close()
})

let emailCounter = 0
function uniqueEmail(): string {
    emailCounter += 1
    return `engine-${Date.now()}-${emailCounter}@example.com`
}

async function register(email: string): Promise<string> {
    const response = await app?.inject({
        method: 'POST',
        url: '/v1/license/account/register',
        body: { email, machine_label: 'test-machine' },
    })
    expect(response?.statusCode).toBe(StatusCodes.OK)
    const code = response?.json()?.code
    expect(code).toBeDefined()
    return code
}

async function activate(code: string, fingerprint = 'fp-deadbeefdeadbeef') {
    return app?.inject({
        method: 'POST',
        url: '/v1/license/activate',
        body: {
            code,
            machine_fingerprint: fingerprint,
            machine_label: 'test-machine',
        },
    })
}

describe('Engine account registration', () => {
    it('creates a free account and returns a code for a brand new address', async () => {
        const email = uniqueEmail()

        const response = await app?.inject({
            method: 'POST',
            url: '/v1/license/account/register',
            body: { email, machine_label: 'test-machine' },
        })

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const body = response?.json()
        expect(body?.status).toBe('sent')
        expect(body?.email).toBe(email)
        expect(body?.expiresAt).toBeDefined()

        // The account is a real one, on the same tables a web sign-up uses —
        // which is what makes upgrading later a click rather than a migration.
        const identity = await databaseConnection()
            .getRepository('user_identity')
            .findOneBy({ email })
        expect(identity).not.toBeNull()
    })

    it('issues a fresh code for an address that already has an account', async () => {
        const email = uniqueEmail()
        const first = await register(email)
        const second = await register(email)

        expect(second).not.toBe(first)

        // Exactly one account, not two. Registering twice must not fork the
        // customer into a second identity.
        const identities = await databaseConnection()
            .getRepository('user_identity')
            .findBy({ email })
        expect(identities).toHaveLength(1)
    })

    it('rejects an address that is not an email', async () => {
        const response = await app?.inject({
            method: 'POST',
            url: '/v1/license/account/register',
            body: { email: 'not-an-email' },
        })
        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })
})

describe('Engine activation', () => {
    it('redeems a code for a JWT the engine can verify offline', async () => {
        const code = await register(uniqueEmail())

        const response = await activate(code)

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const body = response?.json()

        // The engine's wire shape: snake_case, and a token that stands alone.
        expect(body?.token).toBeDefined()
        expect(body?.tier).toBe('free')
        expect(body?.memory_cap).toBe(500)
        expect(body?.features).toEqual([])
        expect(body?.expires_at).toBeDefined()
        expect(body?.license_key).toBeDefined()
        expect(body?.customer_id).toHaveLength(21)

        const claims = licenseSigningService.decodeUnsafe(body.token)
        expect(claims).not.toBeNull()
        expect(claims?.plan_tier).toBe('free')
        expect(claims?.memory_cap).toBe(500)
        // Bound to the machine that asked, so a copied token fails on another.
        expect(claims?.host_binding).toBe('fp-deadbeefdeadbeef')
        // The two claims the refresh task depends on.
        expect(claims?.jti).toBeDefined()
        expect(claims?.refresh_at).toBeGreaterThan(claims!.iat)
        expect(claims?.exp).toBeGreaterThan(claims!.refresh_at - 1)
    })

    it('binds the token to the fingerprint that redeemed it', async () => {
        const code = await register(uniqueEmail())
        const response = await activate(code, 'fp-1111111111111111')
        const claims = licenseSigningService.decodeUnsafe(response?.json()?.token)
        expect(claims?.host_binding).toBe('fp-1111111111111111')
    })

    it('refuses to redeem the same code twice', async () => {
        const code = await register(uniqueEmail())

        const first = await activate(code)
        expect(first?.statusCode).toBe(StatusCodes.OK)

        const second = await activate(code, 'fp-2222222222222222')
        expect(second?.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('refuses an unknown code', async () => {
        const response = await activate('ZZZZ-ZZZZ-ZZZZ')
        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('marks the account verified, because the code proved the mailbox', async () => {
        const email = uniqueEmail()
        const code = await register(email)
        await activate(code)

        const identity = await databaseConnection()
            .getRepository('user_identity')
            .findOneBy({ email })
        expect(identity?.verified).toBe(true)
    })
})

describe('Engine licence refresh', () => {
    it('re-issues a token for a live jti', async () => {
        const code = await register(uniqueEmail())
        const activated = await activate(code)
        const jti = licenseSigningService.decodeUnsafe(activated?.json()?.token)?.jti

        const response = await app?.inject({
            method: 'POST',
            url: '/v1/license/refresh',
            body: { jti },
        })

        expect(response?.statusCode).toBe(StatusCodes.OK)
        const refreshed = licenseSigningService.decodeUnsafe(response?.json()?.token)
        expect(refreshed?.jti).toBe(jti)
        expect(refreshed?.plan_tier).toBe('free')
    })

    it('picks up an entitlement change made since the last refresh', async () => {
        const code = await register(uniqueEmail())
        const activated = await activate(code)
        const jti = licenseSigningService.decodeUnsafe(activated?.json()?.token)?.jti

        // An upgrade, as billing would apply it.
        await databaseConnection()
            .getRepository('license_key')
            .update({ id: jti }, { planTier: 'pro', memoryCap: '100000' })

        const response = await app?.inject({
            method: 'POST',
            url: '/v1/license/refresh',
            body: { jti },
        })

        const refreshed = licenseSigningService.decodeUnsafe(response?.json()?.token)
        expect(refreshed?.plan_tier).toBe('pro')
        expect(refreshed?.memory_cap).toBe(100000)
    })

    it('rejects a revoked jti', async () => {
        const code = await register(uniqueEmail())
        const activated = await activate(code)
        const jti = licenseSigningService.decodeUnsafe(activated?.json()?.token)?.jti

        await licenseKeyService(app!.log).revoke(jti!)

        const response = await app?.inject({
            method: 'POST',
            url: '/v1/license/refresh',
            body: { jti },
        })

        // 401 is the signal the engine reads as "revoked" and acts on by
        // dropping to free tier. Any other status must be treated as
        // "unreachable" and must NOT downgrade the customer, so this
        // assertion is load-bearing on both sides of the wire.
        expect(response?.statusCode).toBe(StatusCodes.UNAUTHORIZED)
    })

    it('rejects an unknown jti', async () => {
        const response = await app?.inject({
            method: 'POST',
            url: '/v1/license/refresh',
            body: { jti: 'nonexistentjti0000000' },
        })
        expect(response?.statusCode).toBe(StatusCodes.UNAUTHORIZED)
    })
})

describe('Engine telemetry ingest', () => {
    const installId = '11111111-2222-4333-8444-555555555555'

    function event(overrides: Record<string, unknown> = {}) {
        return {
            schema_version: 1,
            install_id: installId,
            name: 'active_day',
            occurred_at: new Date().toISOString(),
            engine_version: '0.1.0',
            os: 'macos',
            arch: 'aarch64',
            tier: 'free',
            tool_count: 1,
            tools: ['claude-code'],
            memory_count_bucket: '11_100',
            days_since_install: 3,
            ...overrides,
        }
    }

    it('accepts an anonymous batch with no authentication', async () => {
        const response = await app?.inject({
            method: 'POST',
            url: '/v1/telemetry/events',
            body: { events: [event()] },
        })
        expect(response?.statusCode).toBe(StatusCodes.NO_CONTENT)

        const rows = await databaseConnection()
            .getRepository('engine_telemetry_event')
            .findBy({ installId })
        expect(rows).toHaveLength(1)
        expect(rows[0].customerId).toBeNull()
    })

    it('exports everything held for an install id', async () => {
        await app?.inject({
            method: 'POST',
            url: '/v1/telemetry/events',
            body: { events: [event(), event({ name: 'installed' })] },
        })

        const response = await app?.inject({
            method: 'POST',
            url: '/v1/telemetry/export',
            body: { installId },
        })

        expect(response?.statusCode).toBe(StatusCodes.OK)
        expect(response?.json()?.count).toBe(2)
    })

    it('erases everything held for an install id', async () => {
        await app?.inject({
            method: 'POST',
            url: '/v1/telemetry/events',
            body: { events: [event()] },
        })

        const response = await app?.inject({
            method: 'POST',
            url: '/v1/telemetry/erase',
            body: { installId },
        })

        expect(response?.statusCode).toBe(StatusCodes.OK)
        expect(response?.json()?.erased).toBe(true)

        const rows = await databaseConnection()
            .getRepository('engine_telemetry_event')
            .findBy({ installId })
        expect(rows).toHaveLength(0)
    })

    it('answers an erasure for an unknown install id the same way', async () => {
        // Answering differently would leak which install ids exist, and
        // "we could not find you" is not an acceptable reply to an erasure
        // request from someone who may have already uninstalled.
        const response = await app?.inject({
            method: 'POST',
            url: '/v1/telemetry/erase',
            body: { installId: '99999999-8888-4777-8666-555555555555' },
        })
        expect(response?.statusCode).toBe(StatusCodes.OK)
        expect(response?.json()?.erased).toBe(true)
    })

    it('rejects an install id that is not a UUID', async () => {
        const response = await app?.inject({
            method: 'POST',
            url: '/v1/telemetry/erase',
            body: { installId: 'x'.repeat(36) },
        })
        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })

    it('rejects an event carrying a name outside the closed set', async () => {
        // Schema-level refusal, before the service's own validation. The
        // point is that there is no path by which arbitrary text reaches a
        // column.
        const response = await app?.inject({
            method: 'POST',
            url: '/v1/telemetry/events',
            body: { events: [event({ name: 'arbitrary text from a caller' })] },
        })
        expect(response?.statusCode).toBe(StatusCodes.BAD_REQUEST)
    })
})
