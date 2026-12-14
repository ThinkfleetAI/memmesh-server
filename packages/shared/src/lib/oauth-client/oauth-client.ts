import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * An OAuth client registered against MemMesh's own authorization server.
 *
 * This is what lets a web MCP client (Claude, ChatGPT, Grok) sign a human in.
 * Two kinds of client land in the same table:
 *
 *   - DYNAMIC — created by the client itself through RFC 7591 `/register`.
 *     Public (no secret), PKCE-only. This is the path Claude and ChatGPT take
 *     by default and it needs no human involvement at all.
 *   - MANAGED — created by a platform admin in the console, which returns a
 *     client id AND a secret. For clients that can't do dynamic registration
 *     and need credentials pasted into a settings panel.
 *
 * Registering clients HERE rather than in the upstream identity provider is the
 * point: third-party callback URLs live in this table, so onboarding a new AI
 * platform is a database row instead of an IdP change and a redeploy. The IdP
 * only ever needs to know about MemMesh's own callback.
 */

export const OAUTH_CLIENT_ID_PREFIX = 'mmc_'
export const OAUTH_CLIENT_SECRET_PREFIX = 'mms_'
export const OAUTH_ACCESS_TOKEN_PREFIX = 'mmt_'
export const OAUTH_REFRESH_TOKEN_PREFIX = 'mmr_'

export enum OAuthClientOrigin {
    /** Self-registered via RFC 7591. Public client, PKCE, no secret. */
    DYNAMIC = 'DYNAMIC',
    /** Created by a platform admin in the console. Has a rotatable secret. */
    MANAGED = 'MANAGED',
}

export const OAuthClient = Type.Object({
    ...BaseModelSchema,
    // Clients are a PLATFORM concern: one registration serves every project on
    // the platform, and the signed-in user decides which project a token reaches.
    platformId: ApId,
    clientId: Type.String(),
    displayName: Type.String(),
    redirectUris: Type.Array(Type.String()),
    origin: Type.Enum(OAuthClientOrigin),
    /** First few chars of the secret, for "which credential is this?" in the UI. */
    secretPrefix: Nullable(Type.String()),
    /** When the current secret was issued — surfaced so admins can spot stale ones. */
    secretRotatedAt: Nullable(Type.String()),
    lastUsedAt: Nullable(Type.String()),
    revoked: Type.Boolean(),
})
export type OAuthClient = Static<typeof OAuthClient>

/**
 * Returned ONLY at creation and at rotation — the one time the secret leaves
 * the server. Everything else stores and returns the SHA-256 hash.
 */
export const OAuthClientWithSecret = Type.Composite([
    OAuthClient,
    Type.Object({ clientSecret: Type.String() }),
])
export type OAuthClientWithSecret = Static<typeof OAuthClientWithSecret>

export const CreateOAuthClientRequest = Type.Object({
    displayName: Type.String({ minLength: 1, maxLength: 100 }),
    redirectUris: Type.Array(Type.String({ minLength: 1 }), { minItems: 1 }),
})
export type CreateOAuthClientRequest = Static<typeof CreateOAuthClientRequest>

export const UpdateOAuthClientRequest = Type.Object({
    displayName: Type.Optional(Type.String({ minLength: 1, maxLength: 100 })),
    redirectUris: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { minItems: 1 })),
    revoked: Type.Optional(Type.Boolean()),
})
export type UpdateOAuthClientRequest = Static<typeof UpdateOAuthClientRequest>

export const ListOAuthClientsRequest = Type.Object({
    limit: Type.Optional(Type.Number()),
    cursor: Type.Optional(Type.String()),
})
export type ListOAuthClientsRequest = Static<typeof ListOAuthClientsRequest>
