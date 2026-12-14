import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

import {
    apId,
    isNil,
    OAUTH_ACCESS_TOKEN_PREFIX,
    OAUTH_REFRESH_TOKEN_PREFIX,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { OAuthTokenEntity, OAuthTokenKind, OAuthTokenSchema } from './oauth-token-entity'

export const oauthTokenRepository = repoFactory<OAuthTokenSchema>(OAuthTokenEntity)

/**
 * Lifetimes.
 *
 * The code is deliberately far shorter than the spec's 10-minute ceiling: it
 * crosses a browser redirect and nothing legitimate needs it for longer, so a
 * code scraped from a proxy log or browser history is almost always already
 * dead.
 */
const PENDING_TTL_MS = 10 * 60 * 1000
// How long the consent screen stays valid after the IdP sign-in.
const CONSENT_TTL_MS = 10 * 60 * 1000
const CODE_TTL_MS = 60 * 1000
const ACCESS_TTL_MS = 60 * 60 * 1000
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000

function hashValue(value: string): string {
    return createHash('sha256').update(value).digest('hex')
}

function randomValue(prefix = ''): string {
    return `${prefix}${randomBytes(32).toString('base64url')}`
}

function expiryFrom(ttlMs: number): string {
    return new Date(Date.now() + ttlMs).toISOString()
}

function constantTimeEquals(a: string, b: string): boolean {
    const left = Buffer.from(a, 'utf8')
    const right = Buffer.from(b, 'utf8')
    return left.length === right.length && timingSafeEqual(left, right)
}

/** RFC 7636 S256: the challenge is base64url(sha256(verifier)). */
function verifyPkce(params: {
    codeChallenge: string | null
    codeChallengeMethod: string | null
    codeVerifier: string | undefined
}): boolean {
    const { codeChallenge, codeChallengeMethod, codeVerifier } = params
    if (isNil(codeChallenge)) {
        // No challenge was registered at /authorize, so there is nothing to
        // prove here. Whether a challenge was REQUIRED is enforced upstream.
        return true
    }
    if (isNil(codeVerifier)) {
        return false
    }
    if (codeChallengeMethod === 'plain') {
        return constantTimeEquals(codeVerifier, codeChallenge)
    }
    const computed = createHash('sha256').update(codeVerifier).digest('base64url')
    return constantTimeEquals(computed, codeChallenge)
}

export type ResolvedIdentity = {
    platformId: string
    projectId: string
    userId: string
}

export type IssuedTokens = {
    accessToken: string
    refreshToken: string
    expiresInSeconds: number
}

export const oauthAuthorizationService = (log: FastifyBaseLogger) => ({

    /**
     * Park the client's authorize request and hand back the opaque state we
     * send upstream.
     *
     * The client's own `state`, PKCE challenge and redirect_uri have to survive
     * a full browser round trip to the identity provider and back, and the IdP
     * will not carry them for us. Storing them against a state WE generate also
     * means the IdP never sees the third party's callback at all.
     */
    async beginAuthorization(params: {
        oauthClientId: string
        redirectUri: string
        clientState: string | null
        codeChallenge: string | null
        codeChallengeMethod: string | null
    }): Promise<string> {
        const idpState = randomValue()
        await oauthTokenRepository().save({
            id: apId(),
            kind: 'PENDING' as OAuthTokenKind,
            hashedValue: hashValue(idpState),
            oauthClientId: params.oauthClientId,
            platformId: null,
            projectId: null,
            userId: null,
            clientState: params.clientState,
            redirectUri: params.redirectUri,
            codeChallenge: params.codeChallenge,
            codeChallengeMethod: params.codeChallengeMethod,
            expiresAt: expiryFrom(PENDING_TTL_MS),
            consumed: false,
        })
        return idpState
    },

    /**
     * The identity provider has told us who the user is. Burn the pending row
     * and park the request — identity included — behind a CONSENT row. No
     * authorization code exists yet: one is only minted once the signed-in
     * user explicitly approves the client on our consent page
     * (`approveConsent`). Without this step, anyone who registered a client
     * could send a user with a live IdP session through /authorize and receive
     * a code for their account with no interaction at all.
     */
    async parkForConsent(params: {
        idpState: string
        identity: ResolvedIdentity
    }): Promise<{ consentToken: string, oauthClientId: string, redirectUri: string } | null> {
        const pending = await this.consume(params.idpState, 'PENDING')
        if (isNil(pending) || isNil(pending.redirectUri)) {
            return null
        }
        const consentToken = randomValue()
        await oauthTokenRepository().save({
            id: apId(),
            kind: 'CONSENT' as OAuthTokenKind,
            hashedValue: hashValue(consentToken),
            oauthClientId: pending.oauthClientId,
            platformId: params.identity.platformId,
            projectId: params.identity.projectId,
            userId: params.identity.userId,
            clientState: pending.clientState,
            redirectUri: pending.redirectUri,
            codeChallenge: pending.codeChallenge,
            codeChallengeMethod: pending.codeChallengeMethod,
            expiresAt: expiryFrom(CONSENT_TTL_MS),
            consumed: false,
        })
        return { consentToken, oauthClientId: pending.oauthClientId, redirectUri: pending.redirectUri }
    },

    /**
     * The user clicked Approve. Burn the consent row and mint OUR
     * authorization code, carrying the PKCE challenge forward so the token
     * exchange can still check it.
     */
    async approveConsent(params: {
        consentToken: string
    }): Promise<{ code: string, redirectUri: string, clientState: string | null } | null> {
        const consent = await this.consume(params.consentToken, 'CONSENT')
        if (isNil(consent) || isNil(consent.redirectUri) || isNil(consent.platformId) || isNil(consent.projectId)) {
            return null
        }
        const code = randomValue()
        await oauthTokenRepository().save({
            id: apId(),
            kind: 'CODE' as OAuthTokenKind,
            hashedValue: hashValue(code),
            oauthClientId: consent.oauthClientId,
            platformId: consent.platformId,
            projectId: consent.projectId,
            userId: consent.userId,
            clientState: consent.clientState,
            redirectUri: consent.redirectUri,
            codeChallenge: consent.codeChallenge,
            codeChallengeMethod: consent.codeChallengeMethod,
            expiresAt: expiryFrom(CODE_TTL_MS),
            consumed: false,
        })
        return { code, redirectUri: consent.redirectUri, clientState: consent.clientState }
    },

    /** The user clicked Deny. Burn the consent row; no code is ever minted. */
    async denyConsent(params: {
        consentToken: string
    }): Promise<{ redirectUri: string, clientState: string | null } | null> {
        const consent = await this.consume(params.consentToken, 'CONSENT')
        if (isNil(consent) || isNil(consent.redirectUri)) {
            return null
        }
        return { redirectUri: consent.redirectUri, clientState: consent.clientState }
    },

    /**
     * Exchange an authorization code for tokens.
     *
     * Three checks, each of which is a real attack if skipped: the code must
     * belong to the client presenting it (otherwise one client redeems
     * another's code), the redirect_uri must match the one it was issued
     * against (RFC 6749 §4.1.3), and PKCE must verify (otherwise a code
     * intercepted from the browser is enough on its own).
     */
    async exchangeCode(params: {
        code: string
        oauthClientId: string
        redirectUri: string | undefined
        codeVerifier: string | undefined
    }): Promise<IssuedTokens | null> {
        const row = await this.consume(params.code, 'CODE')
        if (isNil(row)) {
            return null
        }
        if (row.oauthClientId !== params.oauthClientId) {
            log.warn({ oauthClientId: params.oauthClientId }, '[OAuth] code presented by a different client than it was issued to')
            return null
        }
        if (!isNil(row.redirectUri) && row.redirectUri !== params.redirectUri) {
            return null
        }
        if (!verifyPkce({ codeChallenge: row.codeChallenge, codeChallengeMethod: row.codeChallengeMethod, codeVerifier: params.codeVerifier })) {
            return null
        }
        if (isNil(row.platformId) || isNil(row.projectId)) {
            return null
        }
        return this.issueTokens({
            oauthClientId: row.oauthClientId,
            platformId: row.platformId,
            projectId: row.projectId,
            userId: row.userId,
        })
    },

    /**
     * Refresh. The old refresh token is consumed and a new one issued
     * (rotation), so a stolen refresh token is usable at most once and its
     * reuse shows up as a plain failure rather than silent parallel access.
     */
    async refresh(params: { refreshToken: string, oauthClientId: string }): Promise<IssuedTokens | null> {
        const row = await this.consume(params.refreshToken, 'REFRESH')
        if (isNil(row) || row.oauthClientId !== params.oauthClientId) {
            return null
        }
        if (isNil(row.platformId) || isNil(row.projectId)) {
            return null
        }
        return this.issueTokens({
            oauthClientId: row.oauthClientId,
            platformId: row.platformId,
            projectId: row.projectId,
            userId: row.userId,
        })
    },

    async issueTokens(params: {
        oauthClientId: string
        platformId: string
        projectId: string
        userId: string | null
    }): Promise<IssuedTokens> {
        const accessToken = randomValue(OAUTH_ACCESS_TOKEN_PREFIX)
        const refreshToken = randomValue(OAUTH_REFRESH_TOKEN_PREFIX)
        const base = {
            oauthClientId: params.oauthClientId,
            platformId: params.platformId,
            projectId: params.projectId,
            userId: params.userId,
            clientState: null,
            redirectUri: null,
            codeChallenge: null,
            codeChallengeMethod: null,
            consumed: false,
        }
        await oauthTokenRepository().save([
            { ...base, id: apId(), kind: 'ACCESS' as OAuthTokenKind, hashedValue: hashValue(accessToken), expiresAt: expiryFrom(ACCESS_TTL_MS) },
            { ...base, id: apId(), kind: 'REFRESH' as OAuthTokenKind, hashedValue: hashValue(refreshToken), expiresAt: expiryFrom(REFRESH_TTL_MS) },
        ])
        return { accessToken, refreshToken, expiresInSeconds: Math.floor(ACCESS_TTL_MS / 1000) }
    },

    /**
     * Resolve a presented bearer to its owner. Prefix-gated so a MeshKey or a
     * malformed header costs a string comparison rather than a DB round trip.
     */
    async resolveAccessToken(token: string): Promise<{ projectId: string, platformId: string } | null> {
        if (!token.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)) {
            return null
        }
        const row = await oauthTokenRepository().findOneBy({ hashedValue: hashValue(token), kind: 'ACCESS' })
        if (isNil(row) || row.consumed || isNil(row.platformId) || isNil(row.projectId)) {
            return null
        }
        if (new Date(row.expiresAt).getTime() <= Date.now()) {
            return null
        }
        return { projectId: row.projectId, platformId: row.platformId }
    },

    /**
     * Read a single-use value and burn it in the same step.
     *
     * The UPDATE is the guard, not the SELECT: `consumed = false` in the WHERE
     * clause means two concurrent redemptions of one code race in the database
     * and exactly one of them affects a row. Checking-then-updating would let
     * both through.
     */
    async consume(value: string, kind: OAuthTokenKind): Promise<OAuthTokenSchema | null> {
        const hashed = hashValue(value)
        const row = await oauthTokenRepository().findOneBy({ hashedValue: hashed, kind })
        if (isNil(row)) {
            return null
        }
        const result = await oauthTokenRepository().update(
            { id: row.id, consumed: false },
            { consumed: true },
        )
        if (result.affected === 0) {
            log.warn({ kind, id: row.id }, '[OAuth] replay of an already-consumed single-use value')
            return null
        }
        if (new Date(row.expiresAt).getTime() <= Date.now()) {
            return null
        }
        return row
    },

    /** Housekeeping: drop rows that can no longer be redeemed. */
    async pruneExpired(): Promise<number> {
        const result = await oauthTokenRepository()
            .createQueryBuilder()
            .delete()
            .where('"expiresAt" < :now', { now: new Date().toISOString() })
            .execute()
        return result.affected ?? 0
    },
})
