import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common'
import { ThirdPartyAuthnProviderEnum } from './authn-provider-name'

export * from './authn-provider-name'

export const federatedAuthnLoginResponse = Type.Object({
    loginUrl: Type.String(),
    state: Type.Optional(Type.String()),
})
export type FederatedAuthnLoginResponse = Static<typeof federatedAuthnLoginResponse>


export const ClaimTokenRequest = Type.Object({
    providerName: Type.Optional(Type.Enum(ThirdPartyAuthnProviderEnum)),
    code: Type.String(),
    state: Type.Optional(Type.String()),
    // Required by Cognito (and any standard OIDC provider): the redirect_uri
    // sent at token-exchange MUST match the one used at authorize-time. In a
    // multi-frontend setup (app.thinkfleet.ai, growth.thinkfleet.ai,
    // shield.thinkfleet.ai) the backend can't derive this from a single
    // FRONTEND_URL env var, so the frontend that owns the redirect sends
    // the value it actually used. Cognito independently enforces that the
    // value is on the app-client's registered callback list, so this can't
    // be used as an open-redirect vector.
    redirectUri: Type.Optional(Type.String()),
})

export type ClaimTokenRequest = Static<typeof ClaimTokenRequest>

export const GoogleAuthnProviderConfig = Type.Object({
    clientId: Type.String(),
    clientSecret: Type.String(),
})
export type GoogleAuthnProviderConfig = Static<typeof GoogleAuthnProviderConfig>

export const GithubAuthnProviderConfig = Type.Object({
    clientId: Type.String(),
    clientSecret: Type.String(),
})
export type GithubAuthnProviderConfig = Static<typeof GithubAuthnProviderConfig>

export const SAMLAuthnProviderConfig = Type.Object({
    idpMetadata: Type.String(),
    idpCertificate: Type.String(),
})
export type SAMLAuthnProviderConfig = Static<typeof SAMLAuthnProviderConfig>

export const OidcAuthnProviderConfig = Type.Object({
    clientId: Type.String(),
    clientSecret: Type.String(),
    issuer: Type.String(),
    scope: Type.Optional(Type.String()),
})
export type OidcAuthnProviderConfig = Static<typeof OidcAuthnProviderConfig>

export const FederatedAuthnProviderConfig = Type.Object({
    google: Nullable(GoogleAuthnProviderConfig),
    github: Nullable(GithubAuthnProviderConfig),
    saml: Nullable(SAMLAuthnProviderConfig),
    oidc: Nullable(OidcAuthnProviderConfig),
})
export type FederatedAuthnProviderConfig = Static<typeof FederatedAuthnProviderConfig>

export const FederatedAuthnProviderConfigWithoutSensitiveData = Type.Object({
    google: Nullable(Type.Pick(GoogleAuthnProviderConfig, ['clientId'])),
    github: Nullable(Type.Pick(GithubAuthnProviderConfig, ['clientId'])),
    saml: Nullable(Type.Object({})),
    oidc: Nullable(Type.Pick(OidcAuthnProviderConfig, ['clientId', 'issuer'])),
})

export type FederatedAuthnProviderConfigWithoutSensitiveData = Static<typeof FederatedAuthnProviderConfigWithoutSensitiveData>