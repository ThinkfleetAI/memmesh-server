import { ThirdPartyAuthnProviderEnum, UserIdentityProvider } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { domainHelper } from '../helper/domain-helper'
import { authenticationService } from './authentication.service'
import { oidcAuthnProvider } from './oidc-authn-provider'
import { samlAuthnProvider } from './saml-authn-provider'

/**
 * Federated authentication (SSO / OAuth) service.
 * Supports OIDC providers (AWS Cognito, Keycloak, Auth0, etc.) via env vars,
 * and SAML IdPs via platform configuration.
 */
export const federatedAuthnService = (logger: FastifyBaseLogger) => ({
    async login(opts: { platformId: string | undefined; providerName?: ThirdPartyAuthnProviderEnum; identityProvider?: string }): Promise<{ loginUrl: string, state?: string }> {
        // SAML login
        if (opts.providerName === ThirdPartyAuthnProviderEnum.SAML) {
            const samlConfigured = await samlAuthnProvider.isConfigured(opts.platformId)
            if (!samlConfigured) {
                return { loginUrl: '' }
            }
            const loginUrl = await samlAuthnProvider.buildLoginUrl(opts.platformId!)
            return { loginUrl }
        }

        // OIDC login (default)
        if (!oidcAuthnProvider.isConfigured()) {
            return { loginUrl: '' }
        }

        const redirectUri = await this.getThirdPartyRedirectUrl(opts.platformId)
        const result = await oidcAuthnProvider.buildAuthorizationUrl(redirectUri, opts.identityProvider)
        return { loginUrl: result.url, state: result.state }
    },

    async logout(opts: { platformId: string | undefined }): Promise<{ logoutUrl: string }> {
        if (!oidcAuthnProvider.isConfigured()) {
            return { logoutUrl: '' }
        }

        const postLogoutRedirectUri = await domainHelper.getPublicUrl({ path: '/sign-in', platformId: opts.platformId })
        const logoutUrl = await oidcAuthnProvider.buildLogoutUrl(postLogoutRedirectUri)
        return { logoutUrl: logoutUrl ?? '' }
    },

    async claim(opts: { platformId: string | undefined; providerName?: ThirdPartyAuthnProviderEnum; code: string; state?: string; redirectUri?: string; editionSlug?: string | null }) {
        if (opts.providerName === ThirdPartyAuthnProviderEnum.SAML) {
            return this.claimSaml({ platformId: opts.platformId, code: opts.code, editionSlug: opts.editionSlug ?? null })
        }

        return this.claimOidc({ platformId: opts.platformId, code: opts.code, state: opts.state, redirectUri: opts.redirectUri, editionSlug: opts.editionSlug ?? null })
    },

    async claimOidc(opts: { platformId: string | undefined; code: string; state?: string; redirectUri?: string; editionSlug?: string | null }) {
        if (!oidcAuthnProvider.isConfigured()) {
            throw new Error('OIDC authentication is not configured')
        }

        oidcAuthnProvider.validateState(opts.state)

        // Multi-frontend OIDC: the redirect_uri at token-exchange MUST match
        // the one used at authorize-time. The frontend supplies what it used
        // so qa-growth.thinkfleet.ai doesn't get token-exchanged as if it
        // were qa-app.thinkfleet.ai. Cognito enforces the value is on the
        // app-client's callback whitelist, so trusting the client here is
        // bounded by Cognito's own allowlist.
        const redirectUri = opts.redirectUri ?? await this.getThirdPartyRedirectUrl(opts.platformId)
        const tokens = await oidcAuthnProvider.exchangeCodeForTokens(opts.code, redirectUri)
        const claims = await oidcAuthnProvider.validateIdToken(tokens.id_token)

        logger.info({ email: claims.email }, 'OIDC claim successful, creating/linking user')

        return authenticationService(logger).federatedAuthn({
            email: claims.email,
            firstName: claims.given_name ?? '',
            lastName: claims.family_name ?? '',
            newsLetter: false,
            trackEvents: false,
            provider: UserIdentityProvider.OIDC,
            predefinedPlatformId: opts.platformId ?? null,
            imageUrl: claims.picture,
            editionSlug: opts.editionSlug ?? null,
        })
    },

    async claimSaml(opts: { platformId: string | undefined; code: string; editionSlug?: string | null }) {
        if (!opts.platformId) {
            throw new Error('Platform ID is required for SAML authentication')
        }
        const samlConfigured = await samlAuthnProvider.isConfigured(opts.platformId)
        if (!samlConfigured) {
            throw new Error('SAML authentication is not configured for this platform')
        }

        // The 'code' field carries the base64-encoded SAMLResponse for compatibility
        // with the existing ClaimTokenRequest schema
        const samlResponseBody = { SAMLResponse: opts.code }
        const claims = await samlAuthnProvider.handleAcsCallback(opts.platformId, samlResponseBody)

        logger.info({ email: claims.email }, 'SAML claim successful, creating/linking user')

        return authenticationService(logger).federatedAuthn({
            email: claims.email,
            firstName: claims.firstName,
            lastName: claims.lastName,
            newsLetter: false,
            trackEvents: false,
            provider: UserIdentityProvider.SAML,
            predefinedPlatformId: opts.platformId,
            editionSlug: opts.editionSlug ?? null,
        })
    },

    async getThirdPartyRedirectUrl(platformId: string | undefined): Promise<string> {
        return domainHelper.getPublicUrl({ path: '/redirect', platformId })
    },
})
