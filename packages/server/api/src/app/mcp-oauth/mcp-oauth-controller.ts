import { AppSystemProp, securityAccess } from '@activepieces/server-shared'
import { isNil, OAuthClientOrigin } from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { oidcAuthnProvider } from '../authentication/oidc-authn-provider'
import { buildProtectedResourceMetadata, resolveIdentityByEmail } from '../brain/mcp-oauth'
import { domainHelper } from '../helper/domain-helper'
import { system } from '../helper/system/system'
import { platformService } from '../platform/platform.service'
import {
    CONSENT_COOKIE_MAX_AGE_S,
    CONSENT_COOKIE_NAME,
    consentPageCsp,
    consentTokensMatch,
    renderConsentPage,
} from './consent-page'
import { oauthAuthorizationService } from './oauth-authorization-service'
import { oauthClientService } from './oauth-client-service'

/**
 * MemMesh's OAuth 2.1 authorization server — what makes MemMesh connectable
 * from a WEB MCP client.
 *
 * Claude web and ChatGPT will not accept a bearer token you type in. They run
 * the full MCP authorization handshake: discover the authorization server,
 * dynamically register themselves (RFC 7591), then authorization-code + PKCE.
 *
 * WHY WE ARE THE AUTHORIZATION SERVER rather than forwarding to the upstream
 * IdP. The IdP has a fixed callback allowlist that only an operator can change.
 * If third-party callbacks lived there, onboarding each new AI platform would
 * mean an infrastructure change and a deploy — and every product sharing that
 * IdP client would inherit the risk. Owning the client registry moves all of
 * that into a database row. The IdP now needs to know exactly ONE callback,
 * ours, forever.
 *
 *   GET  /.well-known/oauth-authorization-server   RFC 8414 metadata
 *   GET  /.well-known/oauth-protected-resource/*   RFC 9728, canonical location
 *   POST /v1/oauth/register                        RFC 7591 dynamic registration
 *   GET  /v1/oauth/authorize                       validates, then bounces to the IdP
 *   GET  /v1/oauth/callback                        the IdP returns here; we render our consent screen
 *   POST /v1/oauth/consent                         user approves (code minted) or denies
 *   POST /v1/oauth/token                           code/refresh -> our own tokens
 *
 * The tokens issued are OURS and opaque — see oauth-authorization-service.
 */

/** Params the upstream IdP understands. MCP's `resource` and anything else the
 *  client invented are dropped: the IdP rejects unknown parameters. */
const FORWARDED_IDP_PARAMS = ['identity_provider', 'login_hint'] as const

export const mcpOAuthController: FastifyPluginAsyncTypebox = async (app) => {

    app.get('/.well-known/oauth-authorization-server', MetadataRoute, async (_req, reply) => {
        return reply.send(await buildAuthorizationServerMetadata())
    })

    // Same document at the OIDC-style path. MCP clients probe both spellings and
    // give up on the first 404, so serving one and not the other reads as "this
    // server has no authorization server".
    app.get('/.well-known/openid-configuration', MetadataRoute, async (_req, reply) => {
        return reply.send(await buildAuthorizationServerMetadata())
    })

    /**
     * RFC 9728 protected-resource metadata in its CANONICAL location.
     *
     * `brain-controller.ts` already serves this next to each MCP endpoint and
     * the `WWW-Authenticate` challenge points straight at it — but the RFC says
     * the document for resource `https://host/a/b` lives at
     * `https://host/.well-known/oauth-protected-resource/a/b`, and clients that
     * build that URL themselves never read our challenge.
     */
    app.get('/.well-known/oauth-protected-resource/*', ProtectedResourceRoute, async (req, reply) => {
        const wildcard = ((req.params ?? {}) as Record<string, string>)['*'] ?? ''
        // Incoming is the full public path (`api/v1/brains/...`); the builder
        // re-adds the `/api` prefix itself, so strip it back off here.
        const resourcePath = wildcard.replace(/^\/+/, '').replace(/^api\//, '')
        if (!resourcePath.includes('mcp-server/http')) {
            return reply.status(404).send({ error: 'not_found' })
        }
        return reply.send(await buildProtectedResourceMetadata(resourcePath))
    })

    /**
     * RFC 7591 dynamic client registration.
     *
     * Registers a PUBLIC client: no secret is minted, so the client must use
     * PKCE. A browser client cannot keep a credential, and one we minted and
     * handed over would be a credential published to the world. Admins who need
     * a credential (for a client that can't do DCR) create a MANAGED client in
     * the console instead.
     */
    app.post('/v1/oauth/register', RegisterRoute, async (req, reply) => {
        const body = (req.body ?? {}) as Record<string, unknown>
        const redirectUris = Array.isArray(body.redirect_uris)
            ? (body.redirect_uris as unknown[]).filter((u): u is string => typeof u === 'string')
            : []

        if (redirectUris.length === 0) {
            return reply.status(400).send({
                error: 'invalid_redirect_uri',
                error_description: 'redirect_uris is required and must be a non-empty array',
            })
        }

        const platformId = await resolveRegistrationPlatformId()
        if (isNil(platformId)) {
            return reply.status(500).send({
                error: 'server_error',
                error_description: 'No platform is available to register clients against',
            })
        }

        try {
            const client = await oauthClientService(req.log).registerDynamic({
                platformId,
                displayName: typeof body.client_name === 'string' ? body.client_name : 'MCP Client',
                redirectUris,
            })
            return reply.status(201).send({
                client_id: client.clientId,
                client_id_issued_at: Math.floor(Date.now() / 1000),
                redirect_uris: client.redirectUris,
                token_endpoint_auth_method: 'none',
                grant_types: ['authorization_code', 'refresh_token'],
                response_types: ['code'],
                client_name: client.displayName,
            })
        }
        catch (err) {
            req.log.warn({ err, redirectUris }, '[McpOAuth] dynamic client registration rejected')
            return reply.status(400).send({
                error: 'invalid_redirect_uri',
                error_description: 'redirect_uris must be https (or http on loopback) with no fragment',
            })
        }
    })

    /**
     * Authorization endpoint.
     *
     * Validates the client and its redirect_uri against OUR registry — this is
     * the security boundary now, so the checks are exact-match and there is no
     * upstream allowlist behind them. Then parks the request and bounces the
     * browser to the IdP, which only ever sees our own callback.
     */
    app.get('/v1/oauth/authorize', AuthorizeRoute, async (req, reply) => {
        const query = (req.query ?? {}) as Record<string, string | undefined>
        const clientId = query.client_id
        const redirectUri = query.redirect_uri

        if (isNil(clientId) || isNil(redirectUri)) {
            return reply.status(400).send({ error: 'invalid_request', error_description: 'client_id and redirect_uri are required' })
        }

        const client = await oauthClientService(req.log).resolveByClientId(clientId)
        // An unregistered client or an unregistered redirect must NOT be
        // redirected to — that is precisely the open-redirect this check exists
        // to prevent. Fail in place instead.
        if (isNil(client) || !oauthClientService(req.log).allowsRedirectUri(client, redirectUri)) {
            return reply.status(400).send({ error: 'invalid_client', error_description: 'Unknown client, or redirect_uri is not registered for it' })
        }

        // A public client with no PKCE challenge would let anyone who
        // intercepts the code redeem it, since there is no secret to stop them.
        if (client.origin === OAuthClientOrigin.DYNAMIC && isNil(query.code_challenge)) {
            return reply.status(400).send({ error: 'invalid_request', error_description: 'code_challenge is required for public clients' })
        }

        if (!oidcAuthnProvider.isConfigured()) {
            return reply.status(500).send({ error: 'server_error', error_description: 'No identity provider is configured' })
        }

        const idpState = await oauthAuthorizationService(req.log).beginAuthorization({
            oauthClientId: client.id,
            redirectUri,
            clientState: query.state ?? null,
            codeChallenge: query.code_challenge ?? null,
            codeChallengeMethod: query.code_challenge_method ?? 'S256',
        })

        const discovery = await oidcAuthnProvider.getDiscoveryDocument()
        const { clientId: idpClientId, scopes } = oidcAuthnProvider.getResourceServerMetadata()
        const params = new URLSearchParams({
            client_id: idpClientId!,
            response_type: 'code',
            scope: scopes.join(' '),
            redirect_uri: await domainHelper.getPublicApiUrl({ path: 'v1/oauth/callback' }),
            state: idpState,
        })
        for (const key of FORWARDED_IDP_PARAMS) {
            const value = query[key]
            if (typeof value === 'string' && value.length > 0) {
                params.set(key, value)
            }
        }
        // A self-registered client is untrusted: never let an existing IdP
        // session complete the sign-in silently. (Our own consent screen
        // after the callback is the primary control; this makes the IdP
        // re-confirm too.) AP_MCP_OAUTH_IDP_PROMPT overrides the value, and an
        // empty value disables it, for IdPs that reject `prompt=consent`.
        if (client.origin === OAuthClientOrigin.DYNAMIC) {
            const prompt = process.env.AP_MCP_OAUTH_IDP_PROMPT ?? 'consent'
            if (prompt.length > 0) {
                params.set('prompt', prompt)
            }
        }

        return reply.redirect(`${discovery.authorization_endpoint}?${params.toString()}`)
    })

    /**
     * The IdP's callback — the one URL the IdP ever needs allowlisted.
     *
     * Exchanges the IdP code for the user's identity, then mints OUR
     * authorization code and sends the browser on to the third-party client's
     * own registered callback.
     */
    app.get('/v1/oauth/callback', CallbackRoute, async (req, reply) => {
        const query = (req.query ?? {}) as Record<string, string | undefined>
        if (isNil(query.code) || isNil(query.state)) {
            return reply.status(400).send({ error: 'invalid_request', error_description: 'code and state are required' })
        }

        let email: string | undefined
        try {
            const tokens = await oidcAuthnProvider.exchangeCodeForTokens(
                query.code,
                await domainHelper.getPublicApiUrl({ path: 'v1/oauth/callback' }),
            )
            const claims = await oidcAuthnProvider.validateIdToken(tokens.id_token)
            email = claims.email
        }
        catch (err) {
            req.log.warn({ err }, '[McpOAuth] identity provider exchange failed')
            return reply.status(400).send({ error: 'access_denied', error_description: 'Sign-in could not be completed' })
        }

        // We deliberately do NOT auto-provision from an OAuth callback: a user
        // who has never signed in to MemMesh has no project to reach.
        const identity = isNil(email) ? null : await resolveIdentityByEmail(req.log, email)
        if (isNil(identity)) {
            return reply.status(403).send({
                error: 'access_denied',
                error_description: 'This account has no MemMesh workspace yet. Sign in to MemMesh once, then reconnect.',
            })
        }

        // No code yet. Park the request behind our consent screen: the user
        // must see which app is asking and where it will send them, and click
        // Approve, before anything redeemable is minted.
        const parked = await oauthAuthorizationService(req.log).parkForConsent({
            idpState: query.state,
            identity,
        })
        if (isNil(parked)) {
            return reply.status(400).send({ error: 'invalid_request', error_description: 'Sign-in request expired — start again' })
        }
        const client = await oauthClientService(req.log).resolveById(parked.oauthClientId)
        if (isNil(client)) {
            return reply.status(400).send({ error: 'invalid_client', error_description: 'This app is no longer registered' })
        }

        void reply.setCookie(CONSENT_COOKIE_NAME, parked.consentToken, {
            path: '/',
            httpOnly: true,
            secure: consentCookieSecure(),
            sameSite: 'strict',
            maxAge: CONSENT_COOKIE_MAX_AGE_S,
        })
        return reply
            .status(200)
            .header('content-type', 'text/html; charset=utf-8')
            .header('cache-control', 'no-store')
            .header('content-security-policy', consentPageCsp(parked.redirectUri))
            .header('x-frame-options', 'DENY')
            .send(renderConsentPage({
                clientName: client.displayName,
                redirectUri: parked.redirectUri,
                isDynamicClient: client.origin === OAuthClientOrigin.DYNAMIC,
                consentToken: parked.consentToken,
                accountEmail: email ?? null,
            }))
    })

    /**
     * Consent decision. CSRF-protected: the form's single-use consent token
     * must equal the SameSite=Strict cookie set when the page was rendered, so
     * a cross-site auto-submitting form cannot approve on the user's behalf.
     */
    app.post('/v1/oauth/consent', ConsentRoute, async (req, reply) => {
        const body = (req.body ?? {}) as Record<string, unknown>
        const formToken = body.consent
        const cookieToken = req.cookies?.[CONSENT_COOKIE_NAME]
        void reply.clearCookie(CONSENT_COOKIE_NAME, { path: '/' })
        void reply.header('cache-control', 'no-store')

        if (!consentTokensMatch(formToken, cookieToken)) {
            req.log.warn('[McpOAuth] consent POST rejected — missing or mismatched CSRF token')
            return reply.status(403).send({ error: 'access_denied', error_description: 'Consent could not be verified — start the connection again' })
        }

        const authorization = oauthAuthorizationService(req.log)
        if (body.decision !== 'approve') {
            const denied = await authorization.denyConsent({ consentToken: formToken as string })
            if (isNil(denied)) {
                return reply.status(400).send({ error: 'invalid_request', error_description: 'Consent request expired — start again' })
            }
            const target = new URL(denied.redirectUri)
            target.searchParams.set('error', 'access_denied')
            if (!isNil(denied.clientState)) {
                target.searchParams.set('state', denied.clientState)
            }
            return reply.redirect(target.toString(), 303)
        }

        const issued = await authorization.approveConsent({ consentToken: formToken as string })
        if (isNil(issued)) {
            return reply.status(400).send({ error: 'invalid_request', error_description: 'Consent request expired — start again' })
        }
        const target = new URL(issued.redirectUri)
        target.searchParams.set('code', issued.code)
        if (!isNil(issued.clientState)) {
            target.searchParams.set('state', issued.clientState)
        }
        // 303 so the browser follows with a GET, not a re-POST of the form.
        return reply.redirect(target.toString(), 303)
    })

    /**
     * Token endpoint. Authenticates the client (public clients by PKCE alone,
     * managed clients by their secret), then issues our own opaque tokens.
     */
    app.post('/v1/oauth/token', TokenRoute, async (req, reply) => {
        const body = (req.body ?? {}) as Record<string, unknown>
        const asString = (key: string): string | undefined => (typeof body[key] === 'string' ? body[key] as string : undefined)

        const grantType = asString('grant_type')
        const clientId = asString('client_id') ?? basicAuthClientId(req.headers as Record<string, string | undefined> | undefined)
        if (isNil(grantType) || isNil(clientId)) {
            return reply.status(400).send({ error: 'invalid_request', error_description: 'grant_type and client_id are required' })
        }

        const clients = oauthClientService(req.log)
        const client = await clients.resolveByClientId(clientId)
        if (isNil(client) || !clients.verifySecret(client, asString('client_secret'))) {
            // Unknown client and bad credential are one answer: distinguishing
            // them turns this into an oracle for which client ids exist.
            return reply.status(401).send({ error: 'invalid_client' })
        }
        clients.touchLastUsed(client)

        const authorization = oauthAuthorizationService(req.log)
        const issued = grantType === 'refresh_token'
            ? await authorization.refresh({
                refreshToken: asString('refresh_token') ?? '',
                oauthClientId: client.id,
            })
            : grantType === 'authorization_code'
                ? await authorization.exchangeCode({
                    code: asString('code') ?? '',
                    oauthClientId: client.id,
                    redirectUri: asString('redirect_uri'),
                    codeVerifier: asString('code_verifier'),
                })
                : undefined

        if (isNil(issued)) {
            return reply.status(400).send({
                error: issued === undefined ? 'unsupported_grant_type' : 'invalid_grant',
            })
        }

        return reply.send({
            access_token: issued.accessToken,
            refresh_token: issued.refreshToken,
            token_type: 'Bearer',
            expires_in: issued.expiresInSeconds,
        })
    })
}

/** Some clients send credentials as HTTP Basic instead of form fields. */
function basicAuthClientId(headers: Record<string, string | undefined> | undefined): string | undefined {
    const header = headers?.['authorization']
    if (typeof header !== 'string' || !header.toLowerCase().startsWith('basic ')) {
        return undefined
    }
    try {
        const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8')
        const id = decoded.split(':')[0]
        return id.length > 0 ? decodeURIComponent(id) : undefined
    }
    catch {
        return undefined
    }
}

/**
 * Which platform a self-registering client belongs to.
 *
 * Registration is unauthenticated by definition — nobody is signed in yet — so
 * there is no principal to read a platform from. On a single-tenant deployment
 * (which every MemMesh install is today) there is exactly one answer. The
 * client row is only a callback allowlist; what a token can actually reach is
 * decided later, by whichever user signs in.
 */
function consentCookieSecure(): boolean {
    const raw = system.get(AppSystemProp.SESSION_COOKIE_SECURE) ?? 'true'
    return raw.toLowerCase() !== 'false'
}

async function resolveRegistrationPlatformId(): Promise<string | null> {
    const platform = await platformService.getOldestPlatform()
    return platform?.id ?? null
}

async function buildAuthorizationServerMetadata(): Promise<Record<string, unknown>> {
    const { scopes } = oidcAuthnProvider.getResourceServerMetadata()
    const issuer = (await domainHelper.getPublicUrl({ path: '' })).replace(/\/$/, '')

    return {
        issuer,
        authorization_endpoint: await domainHelper.getPublicApiUrl({ path: 'v1/oauth/authorize' }),
        token_endpoint: await domainHelper.getPublicApiUrl({ path: 'v1/oauth/token' }),
        registration_endpoint: await domainHelper.getPublicApiUrl({ path: 'v1/oauth/register' }),
        scopes_supported: scopes,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    }
}

// ── Route configs ─────────────────────────────────────────────────────────
// Every route here is unauthenticated by definition: they are the endpoints a
// client calls BEFORE it has a credential.

const MetadataRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['mcp-oauth'],
        description: 'OAuth 2.0 Authorization Server Metadata (RFC 8414) for the MCP surface',
    },
}

const ProtectedResourceRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['mcp-oauth'],
        description: 'OAuth 2.0 Protected Resource Metadata (RFC 9728) at its canonical well-known path',
    },
}

const RegisterRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['mcp-oauth'],
        description: 'OAuth 2.0 Dynamic Client Registration (RFC 7591) for MCP clients',
        body: Type.Optional(Type.Unknown()),
    },
}

const AuthorizeRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['mcp-oauth'],
        description: 'Authorization endpoint — validates the client, then redirects to the identity provider',
        querystring: Type.Unknown(),
    },
}

const CallbackRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['mcp-oauth'],
        description: 'Identity provider callback — renders the MemMesh consent screen',
        querystring: Type.Unknown(),
    },
}

const ConsentRoute = {
    // Public at the pipeline level (the user has no MemMesh session on this
    // origin yet — they just signed in at the IdP); the handler enforces the
    // consent-token + SameSite cookie check.
    config: { security: securityAccess.public() },
    schema: {
        tags: ['mcp-oauth'],
        description: 'Consent decision for an MCP client authorization request',
        body: Type.Optional(Type.Unknown()),
    },
}

const TokenRoute = {
    config: { security: securityAccess.public() },
    schema: {
        tags: ['mcp-oauth'],
        description: 'Token endpoint — exchanges an authorization code or refresh token for MemMesh tokens',
        body: Type.Optional(Type.Unknown()),
    },
}
