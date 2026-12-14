import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { InventoryMasterPlatform } from './product'

/**
 * Health of a per-project connection to an external sales channel.
 * Operator-facing — drives badges and "Test connection" results.
 */
export enum CommercePlatformConnectionStatus {
    /** Last validation succeeded; pushes are allowed. */
    CONNECTED = 'connected',
    /** Last validation failed; pushes are blocked until re-validation
     *  succeeds. `lastError` carries the message. */
    ERROR = 'error',
    /** Operator explicitly paused the connection without deleting it
     *  (keeps the credentials cached). Pushes are blocked. */
    DISCONNECTED = 'disconnected',
}

// ─── CommercePlatformConnection ─────────────────────────────────────

/**
 * Per-project credentials for an external sales channel. Used by the
 * orchestration layer (slice 5+) to push catalog out and pull orders
 * back in. Distinct from Activepieces' generic app-connection table —
 * commerce wants its own auth lifecycle, status, and validation cadence
 * because pushes happen outside flow runs.
 *
 * Credential shape varies by platform; carried as JSONB:
 *   - SHOPIFY: `{ shopName: string, adminToken: string }`
 *     (Admin API access token from a Shopify custom app)
 *   - WOOCOMMERCE: `{ siteUrl, consumerKey, consumerSecret }` (slice 6)
 *   - BIGCOMMERCE: `{ storeHash, accessToken }` (slice 6)
 *   - SQUARE / ETSY / AMAZON: TBD per-platform
 *
 * Credentials are stored as raw JSONB in v1. A future iteration can
 * wrap with platform-level encryption (re-using the `encryptUtils` /
 * KMS path that app-connection uses). For now, treat the row as
 * sensitive — never log the credentials field.
 */
export const CommercePlatformConnection = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Reuses the InventoryMasterPlatform enum — same set of supported
     *  channels. Note: GROWTH_OS is invalid here (we don't connect to
     *  ourselves). Service layer rejects that value. */
    platform: Type.Enum(InventoryMasterPlatform),
    /** Operator-facing label — multiple Shopify stores per project are
     *  supported via this name. Must be unique per (project, platform). */
    displayName: Type.String(),
    /** Per-platform credentials. Shape documented per-platform above. */
    credentials: Type.Record(Type.String(), Type.Unknown()),
    status: Type.Enum(CommercePlatformConnectionStatus),
    /** Last successful credential validation timestamp. */
    lastValidatedAt: Nullable(Type.String()),
    /** Most recent validation error (or push error). Cleared on next
     *  successful validation. */
    lastError: Nullable(Type.String()),
    /** Free-form per-platform extras — Shopify primary location id,
     *  Woo timezone, etc. Cached so we don't re-fetch on every push. */
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    createdByUserId: Nullable(ApId),
})
export type CommercePlatformConnection = Static<typeof CommercePlatformConnection>

/**
 * Read shape used by list endpoints — strips the credentials field
 * so operator UI calls don't leak the admin token.
 */
export const CommercePlatformConnectionPublic = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    platform: Type.Enum(InventoryMasterPlatform),
    displayName: Type.String(),
    status: Type.Enum(CommercePlatformConnectionStatus),
    lastValidatedAt: Nullable(Type.String()),
    lastError: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    createdByUserId: Nullable(ApId),
})
export type CommercePlatformConnectionPublic = Static<typeof CommercePlatformConnectionPublic>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreateCommercePlatformConnectionRequest = Type.Object({
    platform: Type.Enum(InventoryMasterPlatform),
    displayName: Type.String({ minLength: 1, maxLength: 255 }),
    /** Shape varies per platform — see CommercePlatformConnection. */
    credentials: Type.Record(Type.String(), Type.Unknown()),
})
export type CreateCommercePlatformConnectionRequest = Static<typeof CreateCommercePlatformConnectionRequest>

export const UpdateCommercePlatformConnectionRequest = Type.Object({
    displayName: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    /** When provided, replaces the stored credentials wholesale. Omit
     *  to keep existing credentials (e.g., when only renaming). */
    credentials: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    status: Type.Optional(Type.Enum(CommercePlatformConnectionStatus)),
})
export type UpdateCommercePlatformConnectionRequest = Static<typeof UpdateCommercePlatformConnectionRequest>

export const CommercePlatformConnectionListQuery = Type.Object({
    platform: Type.Optional(Type.Enum(InventoryMasterPlatform)),
    status: Type.Optional(Type.Enum(CommercePlatformConnectionStatus)),
})
export type CommercePlatformConnectionListQuery = Static<typeof CommercePlatformConnectionListQuery>

// ─── Push request shapes ────────────────────────────────────────────

/**
 * Operator-initiated product push to an external platform. The platform
 * + connectionId combo identifies which connection to use. When the
 * project has multiple connections to the same platform (e.g. two
 * Shopify stores), connectionId disambiguates.
 */
export const PushProductRequest = Type.Object({
    platform: Type.Enum(InventoryMasterPlatform),
    /** Optional — when omitted, service picks the first CONNECTED
     *  connection for the platform. Required when the project has
     *  multiple connections for the same platform. */
    connectionId: Type.Optional(ApId),
})
export type PushProductRequest = Static<typeof PushProductRequest>
