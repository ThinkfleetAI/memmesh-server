import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { InventoryMasterPlatform } from './product'

/**
 * Reason an inventory ledger row was written. Each row is immutable —
 * adjustments are appended, never edited or deleted. The current
 * `quantityOnHand` on a variant is the sum of all ledger deltas for
 * that variant.
 *
 * Generic across all commerce verticals — covers retail (orders,
 * returns), production-driven businesses (transfers, damage, manual
 * counts), and platform sync (inbound from Shopify, outbound to
 * BigCommerce).
 */
export enum InventoryAdjustmentReason {
    /** Operator manually changed stock with no other tie. */
    MANUAL_ADJUSTMENT = 'manual_adjustment',
    /** Initial count when a product / variant was first set up. */
    INITIAL_COUNT = 'initial_count',
    /** A new order or accepted quote committed this stock. Negative delta
     *  on the ledger; `quantityCommitted` increases. Stock isn't actually
     *  removed until ORDER_FULFILLED. */
    ORDER_ALLOCATED = 'order_allocated',
    /** Order shipped — committed stock decrements `quantityOnHand` for
     *  real and reverses the prior commitment. */
    ORDER_FULFILLED = 'order_fulfilled',
    /** Order cancelled before fulfillment — releases the prior allocation. */
    ORDER_CANCELLED = 'order_cancelled',
    /** Customer-initiated refund without restock (damaged in transit, etc.). */
    ORDER_REFUNDED = 'order_refunded',
    /** Customer-initiated return where the item is added back to stock. */
    RETURN_RESTOCK = 'return_restock',
    /** Stock loss — damage, theft, audit shrinkage, expiration. */
    DAMAGE_LOSS = 'damage_loss',
    /** Pull-side sync from a non-master platform — observational only,
     *  does not propagate to other platforms. */
    SYNC_INBOUND = 'sync_inbound',
    /** Push-side sync from master platform out to a slave platform.
     *  Recorded so the slave's drift can be measured later. */
    SYNC_OUTBOUND = 'sync_outbound',
    /** Multi-location moves — out of one location, into another. */
    TRANSFER_IN = 'transfer_in',
    TRANSFER_OUT = 'transfer_out',
}

export const InventoryLedgerEntry = Type.Object({
    /** Ledger rows are immutable but we still get `created` / `updated`
     *  from the base schema; treat `updated` as equal to `created`. */
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    productId: ApId,
    /** Required when the product has any non-default variants. For
     *  single-variant products this points at the auto-default variant. */
    variantId: ApId,
    /** Signed delta. Positive = stock increase, negative = stock decrease.
     *  Sum across all rows for a variant equals `quantityOnHand`. */
    delta: Type.Number(),
    reason: Type.Enum(InventoryAdjustmentReason),
    /** Optional foreign-entity reference — e.g. `referenceType: 'order'`,
     *  `referenceId: <orderId>`. Both nullable so manual adjustments
     *  don't have to fabricate a reference. */
    referenceType: Nullable(Type.String()),
    referenceId: Nullable(ApId),
    /** Where this adjustment came from. Most rows will be GROWTH_OS;
     *  SYNC_INBOUND / SYNC_OUTBOUND rows carry the external platform. */
    sourcePlatform: Type.Enum(InventoryMasterPlatform),
    /** Future multi-location support. Null = single-location project. */
    locationId: Nullable(ApId),
    /** Operator-visible note (e.g. "Q3 audit corrected -3 from shrinkage"). */
    note: Nullable(Type.String()),
    /** Denormalized projection of `quantityOnHand` *immediately after*
     *  this row was applied. Useful for audit trails — without it you'd
     *  have to replay the whole ledger. Service writes this in the same
     *  transaction as the row itself. */
    balanceAfter: Type.Number(),
    /** User who triggered the adjustment. Null when system-initiated
     *  (sync, automated allocation). */
    createdByUserId: Nullable(ApId),
})
export type InventoryLedgerEntry = Static<typeof InventoryLedgerEntry>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreateInventoryAdjustmentRequest = Type.Object({
    productId: ApId,
    variantId: ApId,
    delta: Type.Number(),
    reason: Type.Enum(InventoryAdjustmentReason),
    referenceType: Type.Optional(Nullable(Type.String())),
    referenceId: Type.Optional(Nullable(ApId)),
    sourcePlatform: Type.Optional(Type.Enum(InventoryMasterPlatform)),
    locationId: Type.Optional(Nullable(ApId)),
    note: Type.Optional(Nullable(Type.String())),
})
export type CreateInventoryAdjustmentRequest = Static<typeof CreateInventoryAdjustmentRequest>

export const InventoryLedgerListQuery = Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
    cursor: Type.Optional(Type.String()),
    productId: Type.Optional(ApId),
    variantId: Type.Optional(ApId),
    reason: Type.Optional(Type.Enum(InventoryAdjustmentReason)),
})
export type InventoryLedgerListQuery = Static<typeof InventoryLedgerListQuery>
