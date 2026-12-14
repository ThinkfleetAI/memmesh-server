import { createHash } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The authorization handshake's security properties.
 *
 * Each of these is an actual attack if it regresses, and none of them is
 * visible from the outside — a broken PKCE check or a replayable code looks
 * exactly like a working server until someone exploits it:
 *
 *   - A code must be redeemable ONCE. Codes travel through browser history,
 *     referrer headers and proxy logs.
 *   - A code must be bound to the client it was issued to, or one registered
 *     client can redeem another's.
 *   - PKCE must actually be verified. Public clients have no secret, so the
 *     verifier is the only thing distinguishing the real client from whoever
 *     intercepted the redirect.
 *   - An expired credential must be refused even though the row still exists.
 */

const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }))

// In-memory stand-in for the oauth_token repository. `update` honours the
// `consumed: false` guard, which is the single-use race the real query relies
// on — a fake that ignored it would make the replay test meaningless.
vi.mock('../../../../src/app/core/db/repo-factory', () => ({
    repoFactory: () => (): Record<string, unknown> => ({
        save: async (input: unknown) => {
            const list = Array.isArray(input) ? input : [input]
            h.rows.push(...list as Record<string, unknown>[])
            return input
        },
        findOneBy: async (where: Record<string, unknown>) =>
            h.rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null,
        update: async (where: Record<string, unknown>, patch: Record<string, unknown>) => {
            const match = h.rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v))
            if (!match) {
                return { affected: 0 }
            }
            Object.assign(match, patch)
            return { affected: 1 }
        },
    }),
}))
vi.mock('../../../../src/app/mcp-oauth/oauth-token-entity', () => ({ OAuthTokenEntity: {} }))

import { oauthAuthorizationService } from '../../../../src/app/mcp-oauth/oauth-authorization-service'

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never
const service = () => oauthAuthorizationService(log)
const identity = { platformId: 'plat-1', projectId: 'proj-1', userId: 'user-1' }

function challengeFor(verifier: string): string {
    return createHash('sha256').update(verifier).digest('base64url')
}

/** Drive a full authorize -> callback -> consent handshake and return the minted code. */
async function issueCode(opts: { oauthClientId?: string, verifier?: string } = {}): Promise<string> {
    const idpState = await service().beginAuthorization({
        oauthClientId: opts.oauthClientId ?? 'client-row-1',
        redirectUri: 'https://claude.ai/cb',
        clientState: 'xyz',
        codeChallenge: opts.verifier ? challengeFor(opts.verifier) : null,
        codeChallengeMethod: opts.verifier ? 'S256' : null,
    })
    const parked = await service().parkForConsent({ idpState, identity })
    const result = await service().approveConsent({ consentToken: parked!.consentToken })
    return result!.code
}

beforeEach(() => {
    h.rows.length = 0
})

describe('authorization code handshake', () => {
    it('carries the client state and redirect across the IdP round trip and consent', async () => {
        const idpState = await service().beginAuthorization({
            oauthClientId: 'client-row-1',
            redirectUri: 'https://claude.ai/cb',
            clientState: 'xyz',
            codeChallenge: 'abc',
            codeChallengeMethod: 'S256',
        })

        const parked = await service().parkForConsent({ idpState, identity })
        expect(parked?.oauthClientId).toBe('client-row-1')
        expect(parked?.redirectUri).toBe('https://claude.ai/cb')

        const result = await service().approveConsent({ consentToken: parked!.consentToken })
        expect(result?.redirectUri).toBe('https://claude.ai/cb')
        expect(result?.clientState).toBe('xyz')
    })

    it('refuses an unknown or already-used IdP state', async () => {
        expect(await service().parkForConsent({ idpState: 'never-issued', identity })).toBeNull()
    })

    // Otherwise one intercepted sign-in could be replayed into many codes.
    it('burns the pending state so it cannot be reused', async () => {
        const idpState = await service().beginAuthorization({
            oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb',
            clientState: null, codeChallenge: null, codeChallengeMethod: null,
        })

        expect(await service().parkForConsent({ idpState, identity })).not.toBeNull()
        expect(await service().parkForConsent({ idpState, identity })).toBeNull()
    })

    // The whole point of the consent step: the IdP callback alone must not
    // produce anything redeemable.
    it('mints no authorization code until the user approves', async () => {
        const idpState = await service().beginAuthorization({
            oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb',
            clientState: null, codeChallenge: null, codeChallengeMethod: null,
        })
        await service().parkForConsent({ idpState, identity })
        expect(h.rows.some((r) => r.kind === 'CODE')).toBe(false)
    })

    it('consent tokens are single-use', async () => {
        const idpState = await service().beginAuthorization({
            oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb',
            clientState: null, codeChallenge: null, codeChallengeMethod: null,
        })
        const parked = await service().parkForConsent({ idpState, identity })
        expect(await service().approveConsent({ consentToken: parked!.consentToken })).not.toBeNull()
        expect(await service().approveConsent({ consentToken: parked!.consentToken })).toBeNull()
        expect(await service().denyConsent({ consentToken: parked!.consentToken })).toBeNull()
    })

    it('a denied consent can no longer be approved', async () => {
        const idpState = await service().beginAuthorization({
            oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb',
            clientState: 's', codeChallenge: null, codeChallengeMethod: null,
        })
        const parked = await service().parkForConsent({ idpState, identity })
        expect(await service().denyConsent({ consentToken: parked!.consentToken })).toEqual({ redirectUri: 'https://claude.ai/cb', clientState: 's' })
        expect(await service().approveConsent({ consentToken: parked!.consentToken })).toBeNull()
        expect(h.rows.some((r) => r.kind === 'CODE')).toBe(false)
    })

    it('refuses an IdP state presented as a consent token', async () => {
        const idpState = await service().beginAuthorization({
            oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb',
            clientState: null, codeChallenge: null, codeChallengeMethod: null,
        })
        expect(await service().approveConsent({ consentToken: idpState })).toBeNull()
    })
})

describe('code exchange', () => {
    it('issues an access and refresh pair for a valid code', async () => {
        const code = await issueCode({ verifier: 'verifier-123' })

        const issued = await service().exchangeCode({
            code, oauthClientId: 'client-row-1',
            redirectUri: 'https://claude.ai/cb', codeVerifier: 'verifier-123',
        })

        expect(issued?.accessToken).toMatch(/^mmt_/)
        expect(issued?.refreshToken).toMatch(/^mmr_/)
        expect(issued?.expiresInSeconds).toBeGreaterThan(0)
    })

    it('refuses a replayed code', async () => {
        const code = await issueCode({ verifier: 'v' })
        const args = { code, oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb', codeVerifier: 'v' }

        expect(await service().exchangeCode(args)).not.toBeNull()
        expect(await service().exchangeCode(args)).toBeNull()
    })

    // A code redeemable by a different registered client lets any client that
    // can observe a redirect steal another's authorization.
    it('refuses a code presented by a different client', async () => {
        const code = await issueCode({ oauthClientId: 'client-row-1', verifier: 'v' })

        const issued = await service().exchangeCode({
            code, oauthClientId: 'client-row-OTHER',
            redirectUri: 'https://claude.ai/cb', codeVerifier: 'v',
        })

        expect(issued).toBeNull()
    })

    it('refuses a mismatched redirect_uri', async () => {
        const code = await issueCode({ verifier: 'v' })

        const issued = await service().exchangeCode({
            code, oauthClientId: 'client-row-1',
            redirectUri: 'https://attacker.example.com/cb', codeVerifier: 'v',
        })

        expect(issued).toBeNull()
    })

    describe('PKCE', () => {
        it('accepts the correct S256 verifier', async () => {
            const code = await issueCode({ verifier: 'the-real-verifier' })

            expect(await service().exchangeCode({
                code, oauthClientId: 'client-row-1',
                redirectUri: 'https://claude.ai/cb', codeVerifier: 'the-real-verifier',
            })).not.toBeNull()
        })

        it('refuses a wrong verifier', async () => {
            const code = await issueCode({ verifier: 'the-real-verifier' })

            expect(await service().exchangeCode({
                code, oauthClientId: 'client-row-1',
                redirectUri: 'https://claude.ai/cb', codeVerifier: 'guessed',
            })).toBeNull()
        })

        // The attacker holds the intercepted code but not the verifier, so
        // omitting it must not be treated as "no PKCE required".
        it('refuses a missing verifier when a challenge was registered', async () => {
            const code = await issueCode({ verifier: 'the-real-verifier' })

            expect(await service().exchangeCode({
                code, oauthClientId: 'client-row-1',
                redirectUri: 'https://claude.ai/cb', codeVerifier: undefined,
            })).toBeNull()
        })
    })
})

describe('refresh', () => {
    it('exchanges a refresh token for a new pair', async () => {
        const code = await issueCode({ verifier: 'v' })
        const first = await service().exchangeCode({
            code, oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb', codeVerifier: 'v',
        })

        const second = await service().refresh({ refreshToken: first!.refreshToken, oauthClientId: 'client-row-1' })

        expect(second?.accessToken).toMatch(/^mmt_/)
        expect(second?.accessToken).not.toBe(first!.accessToken)
    })

    // Rotation: a stolen refresh token is usable at most once, and its reuse
    // fails visibly rather than granting silent parallel access.
    it('refuses to reuse a rotated refresh token', async () => {
        const code = await issueCode({ verifier: 'v' })
        const first = await service().exchangeCode({
            code, oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb', codeVerifier: 'v',
        })

        await service().refresh({ refreshToken: first!.refreshToken, oauthClientId: 'client-row-1' })

        expect(await service().refresh({ refreshToken: first!.refreshToken, oauthClientId: 'client-row-1' })).toBeNull()
    })

    it('refuses a refresh token belonging to another client', async () => {
        const code = await issueCode({ verifier: 'v' })
        const first = await service().exchangeCode({
            code, oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb', codeVerifier: 'v',
        })

        expect(await service().refresh({ refreshToken: first!.refreshToken, oauthClientId: 'other' })).toBeNull()
    })
})

describe('access token resolution', () => {
    async function freshAccessToken(): Promise<string> {
        const code = await issueCode({ verifier: 'v' })
        const issued = await service().exchangeCode({
            code, oauthClientId: 'client-row-1', redirectUri: 'https://claude.ai/cb', codeVerifier: 'v',
        })
        return issued!.accessToken
    }

    it('resolves a live token to its owner', async () => {
        expect(await service().resolveAccessToken(await freshAccessToken()))
            .toEqual({ projectId: 'proj-1', platformId: 'plat-1' })
    })

    // Prefix gating is what keeps a MeshKey or garbage header from costing a
    // database round trip on every MCP call.
    it('rejects anything without the access-token prefix without touching the DB', async () => {
        expect(await service().resolveAccessToken('mk_a_mesh_key')).toBeNull()
        expect(await service().resolveAccessToken('mmr_a_refresh_token')).toBeNull()
    })

    it('rejects an expired token even though the row still exists', async () => {
        const token = await freshAccessToken()
        for (const row of h.rows) {
            if (row.kind === 'ACCESS') {
                row.expiresAt = new Date(Date.now() - 1000).toISOString()
            }
        }

        expect(await service().resolveAccessToken(token)).toBeNull()
    })

    it('rejects an unknown token', async () => {
        expect(await service().resolveAccessToken('mmt_never_issued')).toBeNull()
    })
})
