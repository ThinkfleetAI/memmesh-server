import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { InventoryMasterPlatform } from './product'

/**
 * Which the platform entity is mirrored on an external platform.
 *
 * `PRODUCT` and `VARIANT` are pushed at create / update time;
 * `ORDER` is mostly pulled inbound from external platforms when GO
 * is not the master and we want to surface those orders in the
 * unified order list. Future kinds (FULFILLMENT, REFUND) plug in
 * here without an enum migration.
 */
export enum PlatformLinkEntityKind {
    PRODUCT = 'product',
    VARIANT = 'variant',
    ORDER = 'order',
}

/**
 * Health of the link between the platform and the external platform for
 * this specific row. Operator-facing — drives badges in the UI.
 */
export enum PlatformLinkSyncState {
    /** Last sync succeeded; external snapshot matches GO state. */
    IN_SYNC = 'in_sync',
    /** Local change made; not yet pushed out. Background worker picks
     *  these up. */
    PENDING_PUSH = 'pending_push',
    /** External webhook fired but we haven't ingested yet. */
    PENDING_PULL = 'pending_pull',
    /** Last sync attempt failed. `syncError` carries the message. */
    ERROR = 'error',
    /** Operator manually disconnected the link (e.g., delisted a product
     *  on Shopify but kept it in GO). External calls are skipped. */
    DISCONNECTED = 'disconnected',
}

export const PlatformLink = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    entityKind: Type.Enum(PlatformLinkEntityKind),
    /** the platform id of the entity being linked (productId, variantId,
     *  orderId — depending on `entityKind`). */
    entityId: ApId,
    /** Re-uses the InventoryMasterPlatform enum since the set of
     *  supported platforms is the same. Note: `GROWTH_OS` is never used
     *  here — links only describe external destinations. */
    platform: Type.Enum(InventoryMasterPlatform),
    /** External system's identifier — Shopify GID, Woo product id,
     *  Etsy listing id, etc. Always stored as a string for consistency
     *  even if the external system uses a numeric id. */
    externalId: Type.String(),
    /** Optional secondary handle the external system uses for URLs
     *  (Shopify product handle, Etsy listing slug). Useful for
     *  building "View on Shopify" links in the UI. */
    externalHandle: Nullable(Type.String()),
    lastSyncedAt: Nullable(Type.String()),
    /** Last successful PUSH timestamp — when GO wrote to the external
     *  platform. Distinct from `lastPulledAt` so drift detection can
     *  tell push-direction issues from pull-direction issues. */
    lastPushedAt: Nullable(Type.String()),
    lastPulledAt: Nullable(Type.String()),
    syncState: Type.Enum(PlatformLinkSyncState),
    /** Most recent error message if `syncState === ERROR`. Cleared on
     *  successful sync. */
    syncError: Nullable(Type.String()),
    /** Platform-specific extras that don't deserve top-level columns —
     *  Shopify metafields snapshot, Etsy production-partner data, Square
     *  catalog version token, etc. */
    platformData: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type PlatformLink = Static<typeof PlatformLink>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreatePlatformLinkRequest = Type.Object({
    entityKind: Type.Enum(PlatformLinkEntityKind),
    entityId: ApId,
    platform: Type.Enum(InventoryMasterPlatform),
    externalId: Type.String({ minLength: 1 }),
    externalHandle: Type.Optional(Nullable(Type.String())),
    platformData: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type CreatePlatformLinkRequest = Static<typeof CreatePlatformLinkRequest>

export const PlatformLinkListQuery = Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
    cursor: Type.Optional(Type.String()),
    entityKind: Type.Optional(Type.Enum(PlatformLinkEntityKind)),
    entityId: Type.Optional(ApId),
    platform: Type.Optional(Type.Enum(InventoryMasterPlatform)),
    syncState: Type.Optional(Type.Enum(PlatformLinkSyncState)),
})
export type PlatformLinkListQuery = Static<typeof PlatformLinkListQuery>
