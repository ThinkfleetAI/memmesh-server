import { OAuthClientOrigin } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * MemMesh's OAuth authorization server — the endpoints Claude web and ChatGPT
 * drive before they hold any credential.
 *
 * The failures worth pinning here are the ones that are silent or dangerous:
 *
 *   - Metadata that omits `registration_endpoint` leaves a web client with no
 *     way to register, and it reports only a generic "couldn't connect".
 *   - `/authorize` is now the ONLY thing standing between a request and an
 *     authorization code. There is no upstream allowlist behind it, so an
 *     unregistered client or redirect_uri must fail IN PLACE — redirecting to
 *     an unvalidated URI is the open redirect that hands codes to attackers.
 *   - The IdP must only ever see OUR callback. If a third-party callback leaked
 *     into the upstream request we'd be back to needing an infra change per
 *     client, which is the whole reason this server exists.
 */

const h = vi.hoisted(() => ({
    getResourceServerMetadata: vi.fn(),
    getDiscoveryDocument: vi.fn(),
    isConfigured: vi.fn(),
    exchangeCodeForTokens: vi.fn(),
    validateIdToken: vi.fn(),
    getPublicUrl: vi.fn(),
    getPublicApiUrl: vi.fn(),
    resolveByClientId: vi.fn(),
    allowsRedirectUri: vi.fn(),
    verifySecret: vi.fn(),
    touchLastUsed: vi.fn(),
    registerDynamic: vi.fn(),
    beginAuthorization: vi.fn(),
    parkForConsent: vi.fn(),
    approveConsent: vi.fn(),
    denyConsent: vi.fn(),
    resolveById: vi.fn(),
    exchangeCode: vi.fn(),
    refresh: vi.fn(),
    resolveIdentityByEmail: vi.fn(),
    getOldestPlatform: vi.fn(),
}))

vi.mock('../../../../src/app/authentication/oidc-authn-provider', () => ({
    oidcAuthnProvider: {
        getResourceServerMetadata: h.getResourceServerMetadata,
        getDiscoveryDocument: h.getDiscoveryDocument,
        isConfigured: h.isConfigured,
        exchangeCodeForTokens: h.exchangeCodeForTokens,
        validateIdToken: h.validateIdToken,
    },
}))
vi.mock('../../../../src/app/helper/domain-helper', () => ({
    domainHelper: { getPublicUrl: h.getPublicUrl, getPublicApiUrl: h.getPublicApiUrl },
}))
vi.mock('../../../../src/app/brain/mcp-oauth', () => ({
    buildProtectedResourceMetadata: vi.fn(async () => ({ resource: 'r' })),
    resolveIdentityByEmail: h.resolveIdentityByEmail,
}))
vi.mock('../../../../src/app/platform/platform.service', () => ({
    platformService: { getOldestPlatform: h.getOldestPlatform },
}))
vi.mock('../../../../src/app/mcp-oauth/oauth-client-service', () => ({
    oauthClientService: (): Record<string, unknown> => ({
        resolveByClientId: h.resolveByClientId,
        allowsRedirectUri: h.allowsRedirectUri,
        verifySecret: h.verifySecret,
        touchLastUsed: h.touchLastUsed,
        registerDynamic: h.registerDynamic,
        resolveById: h.resolveById,
    }),
}))
vi.mock('../../../../src/app/helper/system/system', () => ({
    system: { get: () => undefined },
}))
vi.mock('../../../../src/app/mcp-oauth/oauth-authorization-service', () => ({
    oauthAuthorizationService: (): Record<string, unknown> => ({
        beginAuthorization: h.beginAuthorization,
        parkForConsent: h.parkForConsent,
        approveConsent: h.approveConsent,
        denyConsent: h.denyConsent,
        exchangeCode: h.exchangeCode,
        refresh: h.refresh,
    }),
}))

import { mcpOAuthController } from '../../../../src/app/mcp-oauth/mcp-oauth-controller'

type Handler = (req: unknown, reply: FakeReply) => Promise<unknown>

class FakeReply {
    statusCode = 200
    payload: unknown = undefined
    redirectedTo: string | undefined = undefined
    headers: Record<string, string> = {}
    cookies: Record<string, { value: string, opts: Record<string, unknown> }> = {}
    clearedCookies: string[] = []

    header(name: string, value: string): this {
        this.headers[name.toLowerCase()] = value
        return this
    }
    setCookie(name: string, value: string, opts: Record<string, unknown>): this {
        this.cookies[name] = { value, opts }
        return this
    }
    clearCookie(name: string): this {
        this.clearedCookies.push(name)
        return this
    }

    status(code: number): this {
        this.statusCode = code
        return this
    }
    send(payload: unknown): unknown {
        this.payload = payload
        return payload
    }
    redirect(url: string, code = 302): unknown {
        this.redirectedTo = url
        this.statusCode = code
        return url
    }
}

async function routes(): Promise<Map<string, Handler>> {
    const captured = new Map<string, Handler>()
    const app = {
        get: (path: string, _opts: unknown, handler: Handler) => captured.set(`GET ${path}`, handler),
        post: (path: string, _opts: unknown, handler: Handler) => captured.set(`POST ${path}`, handler),
    }
    await mcpOAuthController(app as never, {} as never)
    return captured
}

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }

async function call(path: string, req: Record<string, unknown>): Promise<FakeReply> {
    const handler = (await routes()).get(path)
    if (handler === undefined) {
        throw new Error(`route ${path} is not registered`)
    }
    const reply = new FakeReply()
    await handler({ log, ...req }, reply)
    return reply
}

const publicClient = {
    id: 'row-1', clientId: 'mmc_abc', origin: OAuthClientOrigin.DYNAMIC,
    redirectUris: ['https://claude.ai/api/mcp/auth_callback'], revoked: false,
}
const managedClient = {
    id: 'row-2', clientId: 'mmc_def', origin: OAuthClientOrigin.MANAGED,
    redirectUris: ['https://partner.example.com/cb'], revoked: false,
}

beforeEach(() => {
    vi.clearAllMocks()
    h.getResourceServerMetadata.mockReturnValue({
        issuer: 'https://idp.example.com', clientId: 'idp-client-1', scopes: ['openid', 'email'],
    })
    h.getDiscoveryDocument.mockResolvedValue({
        issuer: 'https://idp.example.com',
        authorization_endpoint: 'https://idp.example.com/oauth2/authorize',
        token_endpoint: 'https://idp.example.com/oauth2/token',
        jwks_uri: 'https://idp.example.com/jwks',
    })
    h.isConfigured.mockReturnValue(true)
    h.getPublicUrl.mockResolvedValue('https://app.memmesh.ai/')
    h.getPublicApiUrl.mockImplementation(async ({ path }: { path: string }) => `https://app.memmesh.ai/api/${path}`)
    h.allowsRedirectUri.mockImplementation((row: { redirectUris: string[] }, uri: string) => row.redirectUris.includes(uri))
    h.beginAuthorization.mockResolvedValue('idp-state-1')
})

describe('authorization server metadata', () => {
    it('advertises a registration endpoint — without it web clients cannot register', async () => {
        const doc = (await call('GET /.well-known/oauth-authorization-server', {})).payload as Record<string, unknown>
        expect(doc.registration_endpoint).toBe('https://app.memmesh.ai/api/v1/oauth/register')
    })

    it('names ITSELF as issuer with its own endpoints', async () => {
        const doc = (await call('GET /.well-known/oauth-authorization-server', {})).payload as Record<string, unknown>
        expect(doc.issuer).toBe('https://app.memmesh.ai')
        expect(doc.authorization_endpoint).toBe('https://app.memmesh.ai/api/v1/oauth/authorize')
        expect(doc.token_endpoint).toBe('https://app.memmesh.ai/api/v1/oauth/token')
    })

    it('offers PKCE and accepts public clients', async () => {
        const doc = (await call('GET /.well-known/oauth-authorization-server', {})).payload as Record<string, unknown>
        expect(doc.code_challenge_methods_supported).toEqual(['S256'])
        expect(doc.token_endpoint_auth_methods_supported).toContain('none')
    })

    // Clients probe both spellings and give up on the first 404.
    it('is served at both the RFC 8414 and OIDC paths', async () => {
        const r = await routes()
        expect(r.has('GET /.well-known/oauth-authorization-server')).toBe(true)
        expect(r.has('GET /.well-known/openid-configuration')).toBe(true)
    })
})

describe('dynamic client registration', () => {
    beforeEach(() => {
        h.getOldestPlatform.mockResolvedValue({ id: 'plat-1' })
        h.registerDynamic.mockResolvedValue({
            clientId: 'mmc_new', redirectUris: ['https://claude.ai/api/mcp/auth_callback'], displayName: 'Claude',
        })
    })

    it('registers a PUBLIC client and returns no credential', async () => {
        const reply = await call('POST /v1/oauth/register', {
            body: { redirect_uris: ['https://claude.ai/api/mcp/auth_callback'], client_name: 'Claude' },
        })

        expect(reply.statusCode).toBe(201)
        const body = reply.payload as Record<string, unknown>
        expect(body.client_id).toBe('mmc_new')
        expect(body.token_endpoint_auth_method).toBe('none')
        // A credential handed to a browser client is a credential published.
        expect(body).not.toHaveProperty('client_secret')
    })

    it('rejects a registration with no redirect_uris', async () => {
        expect((await call('POST /v1/oauth/register', { body: {} })).statusCode).toBe(400)
    })

    it('surfaces a rejected redirect_uri as 400, not 500', async () => {
        h.registerDynamic.mockRejectedValue(new Error('invalid redirect'))
        const reply = await call('POST /v1/oauth/register', { body: { redirect_uris: ['http://evil.example.com/cb'] } })
        expect(reply.statusCode).toBe(400)
    })
})

describe('authorize', () => {
    it('redirects to the IdP with OUR callback, never the client\'s', async () => {
        h.resolveByClientId.mockResolvedValue(publicClient)

        const reply = await call('GET /v1/oauth/authorize', {
            query: {
                client_id: 'mmc_abc',
                redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
                state: 'xyz',
                code_challenge: 'abc',
                code_challenge_method: 'S256',
            },
        })

        const url = new URL(reply.redirectedTo!)
        expect(url.origin + url.pathname).toBe('https://idp.example.com/oauth2/authorize')
        // The whole point: the IdP allowlist only ever needs this one URL.
        expect(url.searchParams.get('redirect_uri')).toBe('https://app.memmesh.ai/api/v1/oauth/callback')
        expect(url.searchParams.get('state')).toBe('idp-state-1')
    })

    it('parks the client\'s state and PKCE challenge for the round trip', async () => {
        h.resolveByClientId.mockResolvedValue(publicClient)

        await call('GET /v1/oauth/authorize', {
            query: { client_id: 'mmc_abc', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', state: 'xyz', code_challenge: 'abc' },
        })

        expect(h.beginAuthorization).toHaveBeenCalledWith(expect.objectContaining({
            oauthClientId: 'row-1', clientState: 'xyz', codeChallenge: 'abc',
        }))
    })

    // MCP clients always append `resource`; forwarding unknown params breaks
    // the upstream request.
    it('does not forward the MCP `resource` parameter upstream', async () => {
        h.resolveByClientId.mockResolvedValue(publicClient)

        const reply = await call('GET /v1/oauth/authorize', {
            query: {
                client_id: 'mmc_abc', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_challenge: 'abc',
                resource: 'https://app.memmesh.ai/api/v1/brains/mcp-server/http',
            },
        })

        expect(new URL(reply.redirectedTo!).searchParams.has('resource')).toBe(false)
    })

    // THE open-redirect guard.
    it('refuses a redirect_uri the client did not register — in place, not by redirecting', async () => {
        h.resolveByClientId.mockResolvedValue(publicClient)

        const reply = await call('GET /v1/oauth/authorize', {
            query: { client_id: 'mmc_abc', redirect_uri: 'https://attacker.example.com/steal', code_challenge: 'abc' },
        })

        expect(reply.statusCode).toBe(400)
        expect(reply.redirectedTo).toBeUndefined()
        expect(h.beginAuthorization).not.toHaveBeenCalled()
    })

    it('refuses an unknown client without redirecting', async () => {
        h.resolveByClientId.mockResolvedValue(null)

        const reply = await call('GET /v1/oauth/authorize', {
            query: { client_id: 'mmc_nope', redirect_uri: 'https://claude.ai/api/mcp/auth_callback' },
        })

        expect(reply.statusCode).toBe(400)
        expect(reply.redirectedTo).toBeUndefined()
    })

    // A public client has no secret, so without PKCE an intercepted code is
    // enough on its own.
    it('requires PKCE from a public client', async () => {
        h.resolveByClientId.mockResolvedValue(publicClient)

        const reply = await call('GET /v1/oauth/authorize', {
            query: { client_id: 'mmc_abc', redirect_uri: 'https://claude.ai/api/mcp/auth_callback' },
        })

        expect(reply.statusCode).toBe(400)
        expect(h.beginAuthorization).not.toHaveBeenCalled()
    })

    it('forces prompt=consent at the IdP for a self-registered client', async () => {
        h.resolveByClientId.mockResolvedValue(publicClient)

        const reply = await call('GET /v1/oauth/authorize', {
            query: { client_id: 'mmc_abc', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_challenge: 'abc' },
        })

        expect(new URL(reply.redirectedTo!).searchParams.get('prompt')).toBe('consent')
    })

    it('does not force prompt for an admin-managed client', async () => {
        h.resolveByClientId.mockResolvedValue(managedClient)

        const reply = await call('GET /v1/oauth/authorize', {
            query: { client_id: 'mmc_def', redirect_uri: 'https://partner.example.com/cb' },
        })

        expect(new URL(reply.redirectedTo!).searchParams.has('prompt')).toBe(false)
    })

    it('allows a managed client without PKCE, since it authenticates by secret', async () => {
        h.resolveByClientId.mockResolvedValue(managedClient)

        const reply = await call('GET /v1/oauth/authorize', {
            query: { client_id: 'mmc_def', redirect_uri: 'https://partner.example.com/cb' },
        })

        expect(reply.statusCode).toBe(302)
    })
})

describe('identity provider callback', () => {
    beforeEach(() => {
        h.exchangeCodeForTokens.mockResolvedValue({ id_token: 'idt', access_token: 'at', token_type: 'Bearer' })
        h.validateIdToken.mockResolvedValue({ email: 'ryan@example.com', sub: 'sub-1' })
        h.resolveIdentityByEmail.mockResolvedValue({ projectId: 'proj-1', platformId: 'plat-1', userId: 'user-1' })
        h.parkForConsent.mockResolvedValue({
            consentToken: 'consent-tok', oauthClientId: 'row-1', redirectUri: 'https://claude.ai/api/mcp/auth_callback',
        })
        h.resolveById.mockResolvedValue({ ...publicClient, displayName: 'Claude' })
    })

    // The callback must NOT hand a code to the client: a user with a live IdP
    // session would otherwise be authorized for any registered client with no
    // interaction at all.
    it('renders the consent screen instead of redirecting with a code', async () => {
        const reply = await call('GET /v1/oauth/callback', { query: { code: 'idp-code', state: 'idp-state-1' } })

        expect(reply.redirectedTo).toBeUndefined()
        expect(reply.statusCode).toBe(200)
        expect(h.approveConsent).not.toHaveBeenCalled()
        const html = reply.payload as string
        expect(html).toContain('Claude')
        expect(html).toContain('claude.ai')
        expect(html).toContain('value="consent-tok"')
        expect(reply.headers['content-security-policy']).toContain("frame-ancestors 'none'")
        expect(reply.headers['x-frame-options']).toBe('DENY')
        expect(reply.headers['cache-control']).toBe('no-store')
    })

    it('sets the CSRF cookie as HttpOnly + SameSite=Strict', async () => {
        const reply = await call('GET /v1/oauth/callback', { query: { code: 'idp-code', state: 'idp-state-1' } })

        const cookie = reply.cookies['mcp_oauth_consent']
        expect(cookie.value).toBe('consent-tok')
        expect(cookie.opts).toEqual(expect.objectContaining({ httpOnly: true, sameSite: 'strict', secure: true }))
    })

    // We deliberately never auto-provision from an OAuth callback.
    it('refuses an identity with no MemMesh workspace', async () => {
        h.resolveIdentityByEmail.mockResolvedValue(null)

        const reply = await call('GET /v1/oauth/callback', { query: { code: 'idp-code', state: 'idp-state-1' } })

        expect(reply.statusCode).toBe(403)
        expect(reply.redirectedTo).toBeUndefined()
    })

    it('fails closed when the IdP exchange throws', async () => {
        h.exchangeCodeForTokens.mockRejectedValue(new Error('bad code'))

        const reply = await call('GET /v1/oauth/callback', { query: { code: 'stale', state: 'idp-state-1' } })

        expect(reply.statusCode).toBe(400)
        expect(reply.redirectedTo).toBeUndefined()
    })

    it('reports an expired sign-in rather than redirecting nowhere', async () => {
        h.parkForConsent.mockResolvedValue(null)

        const reply = await call('GET /v1/oauth/callback', { query: { code: 'idp-code', state: 'stale-state' } })

        expect(reply.statusCode).toBe(400)
    })
})

describe('consent', () => {
    beforeEach(() => {
        h.approveConsent.mockResolvedValue({
            code: 'our-code', redirectUri: 'https://claude.ai/api/mcp/auth_callback', clientState: 'xyz',
        })
        h.denyConsent.mockResolvedValue({ redirectUri: 'https://claude.ai/api/mcp/auth_callback', clientState: 'xyz' })
    })

    it('on Approve, sends the browser to the client\'s callback with our code and their state', async () => {
        const reply = await call('POST /v1/oauth/consent', {
            body: { consent: 'consent-tok', decision: 'approve' },
            cookies: { mcp_oauth_consent: 'consent-tok' },
        })

        expect(reply.statusCode).toBe(303)
        const url = new URL(reply.redirectedTo!)
        expect(url.origin + url.pathname).toBe('https://claude.ai/api/mcp/auth_callback')
        expect(url.searchParams.get('code')).toBe('our-code')
        expect(url.searchParams.get('state')).toBe('xyz')
        expect(h.approveConsent).toHaveBeenCalledWith({ consentToken: 'consent-tok' })
        expect(reply.clearedCookies).toContain('mcp_oauth_consent')
    })

    it('on Deny, returns access_denied and mints no code', async () => {
        const reply = await call('POST /v1/oauth/consent', {
            body: { consent: 'consent-tok', decision: 'deny' },
            cookies: { mcp_oauth_consent: 'consent-tok' },
        })

        const url = new URL(reply.redirectedTo!)
        expect(url.searchParams.get('error')).toBe('access_denied')
        expect(url.searchParams.has('code')).toBe(false)
        expect(h.approveConsent).not.toHaveBeenCalled()
    })

    // A cross-site auto-submitting form carries no SameSite=Strict cookie.
    it('rejects a POST without the CSRF cookie', async () => {
        const reply = await call('POST /v1/oauth/consent', {
            body: { consent: 'consent-tok', decision: 'approve' },
            cookies: {},
        })

        expect(reply.statusCode).toBe(403)
        expect(reply.redirectedTo).toBeUndefined()
        expect(h.approveConsent).not.toHaveBeenCalled()
    })

    it('rejects a POST whose token does not match the cookie', async () => {
        const reply = await call('POST /v1/oauth/consent', {
            body: { consent: 'attacker-tok', decision: 'approve' },
            cookies: { mcp_oauth_consent: 'consent-tok' },
        })

        expect(reply.statusCode).toBe(403)
        expect(h.approveConsent).not.toHaveBeenCalled()
    })

    it('reports an expired or replayed consent', async () => {
        h.approveConsent.mockResolvedValue(null)

        const reply = await call('POST /v1/oauth/consent', {
            body: { consent: 'consent-tok', decision: 'approve' },
            cookies: { mcp_oauth_consent: 'consent-tok' },
        })

        expect(reply.statusCode).toBe(400)
        expect(reply.redirectedTo).toBeUndefined()
    })
})

describe('token', () => {
    beforeEach(() => {
        h.resolveByClientId.mockResolvedValue(publicClient)
        h.verifySecret.mockReturnValue(true)
        h.exchangeCode.mockResolvedValue({ accessToken: 'mmt_x', refreshToken: 'mmr_y', expiresInSeconds: 3600 })
        h.refresh.mockResolvedValue({ accessToken: 'mmt_z', refreshToken: 'mmr_w', expiresInSeconds: 3600 })
    })

    it('exchanges a code for OUR tokens', async () => {
        const reply = await call('POST /v1/oauth/token', {
            body: { grant_type: 'authorization_code', code: 'c1', code_verifier: 'v1', client_id: 'mmc_abc', redirect_uri: 'https://claude.ai/api/mcp/auth_callback' },
        })

        const body = reply.payload as Record<string, unknown>
        expect(body.access_token).toBe('mmt_x')
        expect(body.refresh_token).toBe('mmr_y')
        expect(body.token_type).toBe('Bearer')
        expect(h.exchangeCode).toHaveBeenCalledWith(expect.objectContaining({ code: 'c1', codeVerifier: 'v1', oauthClientId: 'row-1' }))
    })

    it('handles the refresh grant', async () => {
        const reply = await call('POST /v1/oauth/token', {
            body: { grant_type: 'refresh_token', refresh_token: 'r1', client_id: 'mmc_abc' },
        })

        expect((reply.payload as Record<string, unknown>).access_token).toBe('mmt_z')
        expect(h.refresh).toHaveBeenCalledWith(expect.objectContaining({ refreshToken: 'r1', oauthClientId: 'row-1' }))
    })

    it('rejects a bad client credential as invalid_client', async () => {
        h.verifySecret.mockReturnValue(false)

        const reply = await call('POST /v1/oauth/token', {
            body: { grant_type: 'authorization_code', code: 'c1', client_id: 'mmc_abc', client_secret: 'wrong' },
        })

        expect(reply.statusCode).toBe(401)
        expect(h.exchangeCode).not.toHaveBeenCalled()
    })

    // Unknown client and bad secret must be indistinguishable, or this is an
    // oracle for which client ids exist.
    it('reports an unknown client identically to a bad credential', async () => {
        h.resolveByClientId.mockResolvedValue(null)

        const reply = await call('POST /v1/oauth/token', {
            body: { grant_type: 'authorization_code', code: 'c1', client_id: 'mmc_nope' },
        })

        expect(reply.statusCode).toBe(401)
        expect((reply.payload as Record<string, unknown>).error).toBe('invalid_client')
    })

    it('accepts a client id presented via HTTP Basic', async () => {
        await call('POST /v1/oauth/token', {
            body: { grant_type: 'authorization_code', code: 'c1' },
            headers: { authorization: `Basic ${Buffer.from('mmc_abc:').toString('base64')}` },
        })

        expect(h.resolveByClientId).toHaveBeenCalledWith('mmc_abc')
    })

    it('rejects an unsupported grant type', async () => {
        const reply = await call('POST /v1/oauth/token', { body: { grant_type: 'password', client_id: 'mmc_abc' } })

        expect(reply.statusCode).toBe(400)
        expect((reply.payload as Record<string, unknown>).error).toBe('unsupported_grant_type')
    })

    it('reports a rejected code as invalid_grant', async () => {
        h.exchangeCode.mockResolvedValue(null)

        const reply = await call('POST /v1/oauth/token', {
            body: { grant_type: 'authorization_code', code: 'replayed', client_id: 'mmc_abc' },
        })

        expect(reply.statusCode).toBe(400)
        expect((reply.payload as Record<string, unknown>).error).toBe('invalid_grant')
    })

    it('requires grant_type and client_id', async () => {
        expect((await call('POST /v1/oauth/token', { body: { code: 'c1' } })).statusCode).toBe(400)
    })
})
