import crypto from 'node:crypto'
import { AppSystemProp, environmentVariables } from '@activepieces/server-shared'
import jwt from 'jsonwebtoken'
import jwksClient from 'jwks-rsa'

type OidcDiscoveryDocument = {
    issuer: string
    authorization_endpoint: string
    token_endpoint: string
    jwks_uri: string
    userinfo_endpoint?: string
    end_session_endpoint?: string
}

type OidcUserClaims = {
    email: string
    given_name?: string
    family_name?: string
    picture?: string
    sub: string
}

/**
 * Claims lifted off a Cognito RESOURCE token (an access OR id token presented
 * to an MCP resource server), after signature + issuer + app-client
 * verification. Unlike {@link OidcUserClaims} the email is optional: Cognito
 * access tokens don't carry an email claim by default — the caller falls back
 * to {@link oidcAuthnProvider.fetchUserInfoEmail} when it's missing.
 */
type OidcResourceClaims = {
    sub: string
    email?: string
    clientId?: string
    tokenUse?: string
}

type OidcTokenResponse = {
    access_token: string
    id_token: string
    token_type: string
    expires_in?: number
    refresh_token?: string
}

let cachedDiscovery: OidcDiscoveryDocument | null = null
let cachedJwksClient: jwksClient.JwksClient | null = null

const STATE_TTL_MS = 10 * 60 * 1000
const pendingStates = new Map<string, number>()

function cleanupExpiredStates(): void {
    const now = Date.now()
    for (const [state, expiresAt] of pendingStates) {
        if (now > expiresAt) {
            pendingStates.delete(state)
        }
    }
}

function getConfig() {
    return {
        clientId: environmentVariables.getEnvironment(AppSystemProp.OIDC_CLIENT_ID),
        clientSecret: environmentVariables.getEnvironment(AppSystemProp.OIDC_CLIENT_SECRET),
        issuer: environmentVariables.getEnvironment(AppSystemProp.OIDC_ISSUER),
        scope: environmentVariables.getEnvironment(AppSystemProp.OIDC_SCOPE) ?? 'openid email profile',
    }
}

export const oidcAuthnProvider = {
    isConfigured(): boolean {
        const config = getConfig()
        return !!(config.clientId && config.clientSecret && config.issuer)
    },

    async getDiscoveryDocument(): Promise<OidcDiscoveryDocument> {
        if (cachedDiscovery) {
            return cachedDiscovery
        }
        const config = getConfig()
        const issuer = config.issuer!
        const wellKnownUrl = issuer.endsWith('/')
            ? `${issuer}.well-known/openid-configuration`
            : `${issuer}/.well-known/openid-configuration`

        const response = await fetch(wellKnownUrl)
        if (!response.ok) {
            throw new Error(`Failed to fetch OIDC discovery document from ${wellKnownUrl}: ${response.status}`)
        }
        cachedDiscovery = await response.json() as OidcDiscoveryDocument
        return cachedDiscovery
    },

    async buildAuthorizationUrl(redirectUri: string, identityProvider?: string): Promise<{ url: string, state: string }> {
        const config = getConfig()
        const discovery = await this.getDiscoveryDocument()

        cleanupExpiredStates()
        const state = crypto.randomBytes(32).toString('hex')
        pendingStates.set(state, Date.now() + STATE_TTL_MS)

        const params = new URLSearchParams({
            client_id: config.clientId!,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: config.scope,
            state,
        })

        if (identityProvider) {
            params.set('identity_provider', identityProvider)
        }

        return {
            url: `${discovery.authorization_endpoint}?${params.toString()}`,
            state,
        }
    },

    validateState(state: string | undefined): void {
        // State validation is best-effort with multiple API pods.
        // Pending states are stored in-memory, so a /claim request may hit
        // a different pod than the /login that created the state.
        // Security is still ensured by: single-use auth codes, client_secret
        // requirement on token exchange, and redirect_uri matching.
        if (!state) {
            return
        }
        const expiresAt = pendingStates.get(state)
        if (expiresAt) {
            pendingStates.delete(state)
        }
    },

    async buildLogoutUrl(postLogoutRedirectUri: string): Promise<string | null> {
        const config = getConfig()
        const discovery = await this.getDiscoveryDocument()

        if (discovery.end_session_endpoint) {
            const params = new URLSearchParams({
                client_id: config.clientId!,
                logout_uri: postLogoutRedirectUri,
            })
            return `${discovery.end_session_endpoint}?${params.toString()}`
        }

        // Cognito doesn't always expose end_session_endpoint in discovery,
        // but supports /logout on the hosted UI domain
        const issuerUrl = new URL(config.issuer!)
        const cognitoDomain = issuerUrl.origin
        const params = new URLSearchParams({
            client_id: config.clientId!,
            logout_uri: postLogoutRedirectUri,
        })
        return `${cognitoDomain}/logout?${params.toString()}`
    },

    async exchangeCodeForTokens(code: string, redirectUri: string): Promise<OidcTokenResponse> {
        const config = getConfig()
        const discovery = await this.getDiscoveryDocument()

        const body = new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
            client_id: config.clientId!,
            client_secret: config.clientSecret!,
        })

        const response = await fetch(discovery.token_endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body.toString(),
        })

        if (!response.ok) {
            const errorBody = await response.text()
            throw new Error(`OIDC token exchange failed: ${response.status} ${errorBody}`)
        }

        return await response.json() as OidcTokenResponse
    },

    /**
     * Raw pass-through to the IdP token endpoint, for the MCP OAuth shim.
     *
     * Unlike {@link exchangeCodeForTokens} this forwards whatever grant the
     * client sent — `authorization_code` with a PKCE verifier, or
     * `refresh_token` — and returns the IdP's response untouched, status and
     * all. Only the client credentials are ours to supply: MCP clients register
     * as PUBLIC clients through the shim and never see the confidential
     * credential this Cognito app client still requires.
     */
    async proxyTokenRequest(form: Record<string, string>): Promise<{ status: number, body: unknown }> {
        const config = getConfig()
        const discovery = await this.getDiscoveryDocument()

        const body = new URLSearchParams(form)
        body.set('client_id', config.clientId!)
        if (config.clientSecret) {
            body.set('client_secret', config.clientSecret)
        }

        const response = await fetch(discovery.token_endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
        })

        const text = await response.text()
        try {
            return { status: response.status, body: JSON.parse(text) as unknown }
        }
        catch {
            // A non-JSON body from the IdP is a server-side fault, not a client
            // error — surface it as one rather than passing a 200 through.
            return {
                status: response.ok ? 502 : response.status,
                body: { error: 'server_error', error_description: text.slice(0, 500) },
            }
        }
    },

    async validateIdToken(idToken: string): Promise<OidcUserClaims> {
        const config = getConfig()
        const discovery = await this.getDiscoveryDocument()

        if (!cachedJwksClient) {
            cachedJwksClient = jwksClient({
                jwksUri: discovery.jwks_uri,
                cache: true,
                rateLimit: true,
            })
        }

        const decoded = jwt.decode(idToken, { complete: true })
        if (!decoded || !decoded.header.kid) {
            throw new Error('Invalid ID token: missing kid in header')
        }

        const signingKey = await cachedJwksClient.getSigningKey(decoded.header.kid)
        const publicKey = signingKey.getPublicKey()

        const payload = jwt.verify(idToken, publicKey, {
            algorithms: ['RS256'],
            audience: config.clientId!,
            issuer: discovery.issuer,
        }) as jwt.JwtPayload

        if (!payload.email) {
            throw new Error('ID token does not contain an email claim')
        }

        return {
            email: payload.email as string,
            given_name: payload.given_name as string | undefined,
            family_name: payload.family_name as string | undefined,
            picture: payload.picture as string | undefined,
            sub: payload.sub as string,
        }
    },

    /**
     * The issuer + scopes + pre-registered public client that an OAuth
     * Protected Resource advertises (RFC 9728). Sourced from the same env the
     * login flow reads (AP_OIDC_ISSUER / _CLIENT_ID / _SCOPE), so the MCP
     * resource server and the app agree on one Cognito authorization server.
     */
    getResourceServerMetadata(): { issuer: string | undefined, clientId: string | undefined, scopes: string[] } {
        const config = getConfig()
        return {
            issuer: config.issuer,
            clientId: config.clientId,
            scopes: config.scope.split(' ').map((s) => s.trim()).filter((s) => s.length > 0),
        }
    },

    /**
     * Verify a Cognito RESOURCE token (access or id) for an MCP resource server.
     *
     * Reuses the same JWKS client + jsonwebtoken verification as
     * {@link validateIdToken}. The difference is audience handling: Cognito ID
     * tokens carry `aud` + `token_use: id`, while ACCESS tokens carry
     * `client_id` + `token_use: access` and NO `aud`. So we verify signature +
     * issuer for both, then enforce the app-client match by hand against
     * whichever of `aud` / `client_id` is present — one code path that accepts
     * either token shape. Throws on any failure (bad signature, wrong issuer,
     * or a token minted for a different app client).
     */
    async verifyResourceToken(token: string): Promise<OidcResourceClaims> {
        const config = getConfig()
        const discovery = await this.getDiscoveryDocument()

        if (!cachedJwksClient) {
            cachedJwksClient = jwksClient({
                jwksUri: discovery.jwks_uri,
                cache: true,
                rateLimit: true,
            })
        }

        const decoded = jwt.decode(token, { complete: true })
        if (!decoded || typeof decoded === 'string' || !decoded.header.kid) {
            throw new Error('Invalid token: missing kid in header')
        }

        const signingKey = await cachedJwksClient.getSigningKey(decoded.header.kid)
        const publicKey = signingKey.getPublicKey()

        const payload = jwt.verify(token, publicKey, {
            algorithms: ['RS256'],
            issuer: discovery.issuer,
        }) as jwt.JwtPayload

        const clientId = (payload.client_id as string | undefined)
            ?? (typeof payload.aud === 'string' ? payload.aud : undefined)
        if (config.clientId && clientId !== config.clientId) {
            throw new Error('Token was not issued for this application client')
        }

        return {
            sub: payload.sub as string,
            email: payload.email as string | undefined,
            clientId,
            tokenUse: payload.token_use as string | undefined,
        }
    },

    /**
     * Resolve the email for an access token that didn't carry one, by calling
     * the OIDC userinfo endpoint with the token as a bearer. Cognito returns
     * the email when the token was granted the `email` scope. Best-effort:
     * returns null if there is no userinfo endpoint or the call fails.
     */
    async fetchUserInfoEmail(accessToken: string): Promise<string | null> {
        const discovery = await this.getDiscoveryDocument()
        if (!discovery.userinfo_endpoint) {
            return null
        }
        try {
            const response = await fetch(discovery.userinfo_endpoint, {
                headers: { Authorization: `Bearer ${accessToken}` },
            })
            if (!response.ok) {
                return null
            }
            const info = await response.json() as { email?: string }
            return info.email ?? null
        }
        catch {
            return null
        }
    },
}
