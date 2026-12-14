import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'

export enum AuthMode {
    OAUTH2 = 'OAUTH2',
    OAUTH1 = 'OAUTH1',
    OAUTH2_CC = 'OAUTH2_CC',
    API_KEY = 'API_KEY',
    BASIC = 'BASIC',
    JWT = 'JWT',
    TWO_STEP = 'TWO_STEP',
    CUSTOM = 'CUSTOM',
    NONE = 'NONE',
}

export const ProviderProxyRetryConfig = Type.Object({
    at: Type.Optional(Type.Array(Type.String())),
    after: Type.Optional(Type.Array(Type.String())),
    remaining: Type.Optional(Type.String()),
    error_code: Type.Optional(Type.Array(Type.String())),
    in_body: Type.Optional(Type.Object({
        path: Type.String(),
        value: Type.String(),
        strategy: Type.String(),
    })),
})
export type ProviderProxyRetryConfig = Static<typeof ProviderProxyRetryConfig>

export const ProviderProxyPaginateConfig = Type.Object({
    type: Type.String(),
    cursor_path_in_response: Type.Optional(Type.String()),
    cursor_name_in_request: Type.Optional(Type.String()),
    limit_name_in_request: Type.Optional(Type.String()),
    link_rel_in_response_header: Type.Optional(Type.String()),
    response_path: Type.Optional(Type.String()),
})
export type ProviderProxyPaginateConfig = Static<typeof ProviderProxyPaginateConfig>

export const ProviderProxyConfig = Type.Object({
    base_url: Type.Optional(Type.String()),
    headers: Type.Optional(Type.Record(Type.String(), Type.String())),
    query: Type.Optional(Type.Record(Type.String(), Type.String())),
    retry: Type.Optional(ProviderProxyRetryConfig),
    paginate: Type.Optional(ProviderProxyPaginateConfig),
    decompress: Type.Optional(Type.Boolean()),
})
export type ProviderProxyConfig = Static<typeof ProviderProxyConfig>

export const ProviderConnectionConfigField = Type.Object({
    type: Type.String(),
    title: Type.Optional(Type.String()),
    description: Type.Optional(Type.String()),
    format: Type.Optional(Type.String()),
    pattern: Type.Optional(Type.String()),
    prefix: Type.Optional(Type.String()),
    example: Type.Optional(Type.String()),
    optional: Type.Optional(Type.Boolean()),
    automated: Type.Optional(Type.Boolean()),
    doc_section: Type.Optional(Type.String()),
})
export type ProviderConnectionConfigField = Static<typeof ProviderConnectionConfigField>

export const Provider = Type.Object({
    ...BaseModelSchema,
    slug: Type.String(),
    displayName: Type.String(),
    authMode: Type.Enum(AuthMode),
    authorizationUrl: Type.Optional(Type.String()),
    tokenUrl: Type.Optional(Type.String()),
    refreshUrl: Type.Optional(Type.String()),
    defaultScopes: Type.Optional(Type.Array(Type.String())),
    scopeSeparator: Type.Optional(Type.String()),
    authorizationParams: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    tokenParams: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    proxyBaseUrl: Type.Optional(Type.String()),
    proxyConfig: Type.Optional(ProviderProxyConfig),
    connectionConfigFields: Type.Optional(Type.Record(Type.String(), ProviderConnectionConfigField)),
    categories: Type.Optional(Type.Array(Type.String())),
    disablePkce: Type.Optional(Type.Boolean()),
    authorizationMethod: Type.Optional(Type.String()),
    bodyFormat: Type.Optional(Type.String()),
    tokenResponseMetadata: Type.Optional(Type.Array(Type.String())),
    alternateAccessTokenResponsePath: Type.Optional(Type.String()),
    docs: Type.Optional(Type.String()),
    logoUrl: Type.Optional(Type.String()),
    nativeOAuthEnabled: Type.Optional(Type.Boolean()),
    revokeUrl: Type.Optional(Type.String()),
})
export type Provider = Static<typeof Provider>

export const ListProvidersRequest = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number()),
    authMode: Type.Optional(Type.Enum(AuthMode)),
    category: Type.Optional(Type.String()),
    search: Type.Optional(Type.String()),
})
export type ListProvidersRequest = Static<typeof ListProvidersRequest>
