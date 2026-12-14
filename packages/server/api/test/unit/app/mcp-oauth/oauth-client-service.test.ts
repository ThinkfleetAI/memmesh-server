import { OAuthClientOrigin } from '@activepieces/shared'
import { describe, expect, it, vi } from 'vitest'

/**
 * Client registry rules.
 *
 * `isValidRedirectUri` is now the security boundary for registration — there is
 * no upstream identity-provider allowlist behind it any more. An
 * over-permissive check here is an open redirect that hands authorization codes
 * to whoever registered the callback.
 */

vi.mock('../../../../src/app/core/db/repo-factory', () => ({
    repoFactory: () => (): Record<string, unknown> => ({}),
}))
vi.mock('../../../../src/app/mcp-oauth/oauth-client-entity', () => ({ OAuthClientEntity: {} }))

import { isValidRedirectUri, oauthClientService, redirectUriMatches } from '../../../../src/app/mcp-oauth/oauth-client-service'

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never

describe('redirect uri validation', () => {
    it.each([
        // The callbacks that actually matter.
        ['https://claude.ai/api/mcp/auth_callback', true],
        ['https://claude.com/api/mcp/auth_callback', true],
        ['https://chatgpt.com/connector_platform_oauth_redirect', true],
        // Locally-run clients (MCP Inspector, native clients) use loopback.
        ['http://localhost:6274/oauth/callback', true],
        ['http://127.0.0.1:8080/cb', true],
        // Plain http off-loopback puts the code on the wire in clear.
        ['http://example.com/cb', false],
        ['http://evil.example.com/steal', false],
        // A fragment on a redirect_uri is forbidden by RFC 6749 §3.1.2.
        ['https://claude.ai/cb#frag', false],
        // Wildcards would defeat exact matching entirely.
        ['https://*.example.com/cb', false],
        // Not URLs, or dangerous schemes.
        ['not-a-url', false],
        ['javascript:alert(1)', false],
        ['data:text/html,<script>', false],
        ['', false],
    ])('%s -> %s', (uri, expected) => {
        expect(isValidRedirectUri(uri as string)).toBe(expected)
    })
})

describe('redirect uri matching', () => {
    const client = {
        redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
    } as never

    it('matches only exactly', () => {
        expect(oauthClientService(log).allowsRedirectUri(client, 'https://claude.ai/api/mcp/auth_callback')).toBe(true)
    })

    // Prefix or startsWith matching is the classic open-redirect bug: an
    // attacker appends a path or a query and receives the code.
    it.each([
        'https://claude.ai/api/mcp/auth_callback/extra',
        'https://claude.ai/api/mcp/auth_callback?next=https://evil.example.com',
        'https://claude.ai.evil.example.com/api/mcp/auth_callback',
        'https://claude.ai/api/mcp/auth_callbacks',
    ])('refuses %s', (uri) => {
        expect(oauthClientService(log).allowsRedirectUri(client, uri)).toBe(false)
    })

    /**
     * RFC 8252 §7.3. A natively-installed client binds an ephemeral loopback
     * port it cannot know when it registers, so exact-matching those would mean
     * a native client can never redeem its own registration.
     */
    describe('loopback ports (RFC 8252 §7.3)', () => {
        const native = { redirectUris: ['http://127.0.0.1:6274/oauth/callback'] } as never

        it('allows a different port on the same loopback path', () => {
            expect(oauthClientService(log).allowsRedirectUri(native, 'http://127.0.0.1:51234/oauth/callback')).toBe(true)
        })

        it('still requires the same path', () => {
            expect(oauthClientService(log).allowsRedirectUri(native, 'http://127.0.0.1:51234/elsewhere')).toBe(false)
        })

        it('does not let loopback stand in for a real host', () => {
            expect(oauthClientService(log).allowsRedirectUri(native, 'http://evil.example.com:6274/oauth/callback')).toBe(false)
        })

        it('does not treat localhost and 127.0.0.1 as the same host', () => {
            expect(oauthClientService(log).allowsRedirectUri(native, 'http://localhost:6274/oauth/callback')).toBe(false)
        })

        // The port exception is for loopback only. Granting it to https hosts
        // would let anyone on another port of a shared host collect codes.
        it('gives https redirects no port latitude', () => {
            const web = { redirectUris: ['https://claude.ai/api/mcp/auth_callback'] } as never
            expect(oauthClientService(log).allowsRedirectUri(web, 'https://claude.ai:8443/api/mcp/auth_callback')).toBe(false)
        })
    })
})

describe('redirectUriMatches', () => {
    it('is exact for anything not on loopback', () => {
        expect(redirectUriMatches('https://a.example.com/cb', 'https://a.example.com/cb')).toBe(true)
        expect(redirectUriMatches('https://a.example.com/cb', 'https://b.example.com/cb')).toBe(false)
    })

    it('refuses unparseable input rather than throwing', () => {
        expect(redirectUriMatches('not-a-url', 'also-not-a-url')).toBe(false)
    })
})

describe('client authentication', () => {
    const service = oauthClientService(log)

    // Public clients prove themselves with PKCE, not a secret. Accepting a
    // presented secret for one would mean a caller confused about which client
    // it is silently authenticates anyway.
    it('accepts a dynamic client that presents no secret', () => {
        const client = { origin: OAuthClientOrigin.DYNAMIC, hashedSecret: null } as never
        expect(service.verifySecret(client, undefined)).toBe(true)
    })

    it('refuses a dynamic client that presents one', () => {
        const client = { origin: OAuthClientOrigin.DYNAMIC, hashedSecret: null } as never
        expect(service.verifySecret(client, 'mms_anything')).toBe(false)
    })

    it('refuses a managed client with no secret presented', () => {
        const client = { origin: OAuthClientOrigin.MANAGED, hashedSecret: 'abc' } as never
        expect(service.verifySecret(client, undefined)).toBe(false)
    })

    it('refuses a managed client with the wrong secret', () => {
        const client = { origin: OAuthClientOrigin.MANAGED, hashedSecret: 'not-the-hash' } as never
        expect(service.verifySecret(client, 'mms_wrong')).toBe(false)
    })

    it('accepts a managed client with the right secret', async () => {
        const { createHash } = await import('node:crypto')
        const secret = 'mms_correct_horse'
        const client = {
            origin: OAuthClientOrigin.MANAGED,
            hashedSecret: createHash('sha256').update(secret).digest('hex'),
        } as never

        expect(service.verifySecret(client, secret)).toBe(true)
    })
})
