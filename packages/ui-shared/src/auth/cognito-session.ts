/**
 * Cognito session types + URL helpers shared across product apps.
 *
 * Token storage itself is backend-owned (HttpOnly cookie at `.thinkfleet.ai`).
 * These helpers only build URLs + decode session claims.
 */

export type CognitoSessionClaims = {
    /** Cognito user sub (stable unique id). */
    sub: string
    email: string
    email_verified?: boolean
    given_name?: string
    family_name?: string
    picture?: string
    /** ISO timestamp — `exp` claim converted. */
    expiresAt: string
}

export type CognitoLoginOptions = {
    /** Base URL of the Cognito user pool's custom domain (e.g. https://auth.thinkfleet.ai). */
    authDomain: string
    /** App client id for the current frontend. */
    clientId: string
    /** Where Cognito should return the user after login (e.g. https://growth.thinkfleet.ai/redirect). */
    redirectUri: string
    /** Override scope. Defaults to 'openid email profile'. */
    scope?: string
    /** Force a specific identity provider (e.g. 'Google', 'SAML-myclient'). Omit for hosted UI with all options. */
    identityProvider?: string
    /** Opaque state the backend signed — round-trips through the OAuth flow. */
    state?: string
}

function encodeParams(p: Record<string, string | undefined>): string {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(p)) {
        if (v !== undefined && v !== '') sp.set(k, v)
    }
    return sp.toString()
}

/**
 * Build the Cognito authorize URL. Always uses `response_type=code` (lowercase
 * — Managed Login v1 had a bug with uppercase; v2 tolerates both but lowercase
 * is the spec-correct form).
 */
export function buildCognitoLoginUrl(opts: CognitoLoginOptions): string {
    const qs = encodeParams({
        response_type: 'code',
        client_id: opts.clientId,
        redirect_uri: opts.redirectUri,
        scope: opts.scope ?? 'openid email profile',
        state: opts.state,
        identity_provider: opts.identityProvider,
    })
    return `${opts.authDomain.replace(/\/$/, '')}/oauth2/authorize?${qs}`
}

export type CognitoLogoutOptions = {
    authDomain: string
    clientId: string
    /** Where to send the user after Cognito signs them out. */
    logoutUri: string
}

export function buildCognitoLogoutUrl(opts: CognitoLogoutOptions): string {
    const qs = encodeParams({
        client_id: opts.clientId,
        logout_uri: opts.logoutUri,
    })
    return `${opts.authDomain.replace(/\/$/, '')}/logout?${qs}`
}

/**
 * Decode a JWT ID token payload (no signature verification — the server has
 * already validated). Used by apps to render the current user's name/email
 * from the session cookie without an extra round trip.
 */
export function decodeIdTokenClaims(idToken: string): CognitoSessionClaims | null {
    try {
        const parts = idToken.split('.')
        if (parts.length !== 3) return null
        const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
        const exp = typeof payload.exp === 'number' ? payload.exp : 0
        return {
            sub: String(payload.sub ?? ''),
            email: String(payload.email ?? ''),
            email_verified: Boolean(payload.email_verified),
            given_name: payload.given_name ? String(payload.given_name) : undefined,
            family_name: payload.family_name ? String(payload.family_name) : undefined,
            picture: payload.picture ? String(payload.picture) : undefined,
            expiresAt: new Date(exp * 1000).toISOString(),
        }
    }
    catch {
        return null
    }
}

export function isSessionExpired(claims: CognitoSessionClaims | null, nowIso?: string): boolean {
    if (!claims) return true
    const now = nowIso ? Date.parse(nowIso) : Date.now()
    return Date.parse(claims.expiresAt) <= now
}
