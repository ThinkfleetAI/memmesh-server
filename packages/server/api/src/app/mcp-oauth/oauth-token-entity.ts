import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'

/**
 * Every short-lived secret the authorization server hands out, in one table.
 *
 * Four kinds ride the same row shape because they're the same thing at
 * different stages of one handshake:
 *
 *   PENDING  the state we send to the upstream IdP, holding the client's own
 *            authorize request across the browser round trip. Without this the
 *            client's `state`, PKCE challenge and redirect_uri would be lost
 *            the moment we bounce to the IdP.
 *   CONSENT  the IdP has told us who the user is; waiting for them to click
 *            Approve on our consent page. Carries the identity. Single-use.
 *   CODE     the authorization code WE mint after the user approves the
 *            client. Single-use, PKCE-bound.
 *   ACCESS   the bearer an MCP client presents. Opaque, not a JWT — it resolves
 *            by hash lookup exactly like a MeshKey, so revocation is a DELETE
 *            and there are no signing keys to manage or rotate.
 *   REFRESH  exchanged for a new ACCESS without sending the user back through
 *            the browser.
 *
 * Only the SHA-256 hash of each value is stored, so a leaked table can't be
 * replayed.
 */

export type OAuthTokenKind = 'PENDING' | 'CONSENT' | 'CODE' | 'ACCESS' | 'REFRESH'

export type OAuthTokenSchema = {
    id: string
    created: string
    updated: string
    kind: OAuthTokenKind
    hashedValue: string
    oauthClientId: string
    // Unset on PENDING and resolved at the IdP callback: we don't know who the
    // user is until they've actually signed in.
    platformId: string | null
    projectId: string | null
    userId: string | null
    // Echoed back to the client verbatim on redirect — CSRF protection that
    // belongs to the client, not to us.
    clientState: string | null
    redirectUri: string | null
    codeChallenge: string | null
    codeChallengeMethod: string | null
    expiresAt: string
    consumed: boolean
}

export const OAuthTokenEntity = new EntitySchema<OAuthTokenSchema>({
    name: 'oauth_token',
    columns: {
        ...BaseColumnSchemaPart,
        kind: {
            type: String,
            nullable: false,
        },
        hashedValue: {
            type: String,
            nullable: false,
        },
        oauthClientId: ApIdSchema,
        platformId: {
            type: 'character varying',
            length: 21,
            nullable: true,
        },
        projectId: {
            type: 'character varying',
            length: 21,
            nullable: true,
        },
        userId: {
            type: 'character varying',
            length: 21,
            nullable: true,
        },
        clientState: {
            type: String,
            nullable: true,
        },
        redirectUri: {
            type: String,
            nullable: true,
        },
        codeChallenge: {
            type: String,
            nullable: true,
        },
        codeChallengeMethod: {
            type: String,
            nullable: true,
        },
        expiresAt: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        consumed: {
            type: Boolean,
            nullable: false,
            default: false,
        },
    },
    indices: [
        {
            // Every presented bearer resolves through this.
            name: 'oauth_token_hashed_value',
            columns: ['hashedValue'],
            unique: true,
        },
        {
            name: 'oauth_token_client_id',
            columns: ['oauthClientId'],
            unique: false,
        },
        {
            // Sweeping expired rows, and revoking everything for one client.
            name: 'oauth_token_expires_at',
            columns: ['expiresAt'],
            unique: false,
        },
    ],
})
