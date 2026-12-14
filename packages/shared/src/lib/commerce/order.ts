import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

// ─── Enums ───────────────────────────────────────────────────────────

/**
 * Combined order lifecycle. Slice 2 only ever creates orders in OPEN
 * state (on quote-accept); slice 3 adds the operator UI for the
 * remaining transitions.
 *
 * Generic across verticals — service businesses (no shipping) ride
 * this same enum: OPEN → AWAITING_PAYMENT → PAID → DELIVERED works
 * for a haircut booking just as well as for a t-shirt.
 */
export enum OrderStatus {
    /** Created from an accepted quote that required customer proof
     *  approval. Cannot transition forward until the customer signs
     *  off on the design proof — see Order.proofApprovedAt. Operators
     *  can override the gate with a manual approval (e.g. customer
     *  approved by phone). */
    AWAITING_APPROVAL = 'awaiting_approval',
    /** Newly created. Default landing state from quote-accept and
     *  from external-platform inbound (Shopify webhook in slice 5). */
    OPEN = 'open',
    /** Sent payment request; waiting on customer payment. */
    AWAITING_PAYMENT = 'awaiting_payment',
    /** Payment received; queued for fulfillment. */
    PAID = 'paid',
    /** Being prepared / produced / picked. */
    FULFILLING = 'fulfilling',
    /** Out for delivery. */
    SHIPPED = 'shipped',
    /** Customer received. Terminal happy state. */
    DELIVERED = 'delivered',
    /** Cancelled before fulfillment. Restores any allocated inventory. */
    CANCELLED = 'cancelled',
    /** Refund issued post-fulfillment. May or may not restore inventory
     *  (operator chooses RETURN_RESTOCK vs ORDER_REFUNDED at refund time). */
    REFUNDED = 'refunded',
}

/**
 * How the order entered the platform. Drives downstream sync behavior —
 * orders sourced from Shopify shouldn't push back to Shopify; orders
 * created from quote-accept are GO-native and may push out to other
 * channels if configured.
 */
export enum OrderSource {
    /** Created in the platform from an accepted quote. */
    QUOTE_ACCEPT = 'quote_accept',
    /** Created directly in the platform by the operator (POS-style, no
     *  prior quote). v2 — the slice-3 UI may add this entry point. */
    DIRECT = 'direct',
    /** Pulled from Shopify via webhook or polling. Slice 5. */
    SHOPIFY = 'shopify',
    /** Pulled from WooCommerce. Slice 6. */
    WOOCOMMERCE = 'woocommerce',
    /** Pulled from BigCommerce. Slice 6. */
    BIGCOMMERCE = 'bigcommerce',
    /** Pulled from Square. v2. */
    SQUARE = 'square',
    /** Pulled from Etsy. v2. */
    ETSY = 'etsy',
    /** Pulled from Amazon SP-API. v2. */
    AMAZON = 'amazon',
}

// ─── OrderLineItem ──────────────────────────────────────────────────

export const OrderLineItem = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    orderId: ApId,
    productId: Nullable(ApId),
    variantId: Nullable(ApId),
    /** Snapshot at order-creation. Once persisted, NEVER updated even
     *  if the underlying product/variant changes — operator-facing
     *  invoices and refund records depend on this being stable. */
    sku: Nullable(Type.String()),
    name: Type.String(),
    description: Nullable(Type.String()),
    quantity: Type.Number({ minimum: 1 }),
    unitPriceCents: Type.Number({ minimum: 0 }),
    lineSubtotalCents: Type.Number({ minimum: 0 }),
    sortOrder: Type.Number(),
    imageUrl: Nullable(Type.String()),
    /** Quantity already shipped/fulfilled out of `quantity`. v1 fulfills
     *  whole orders at once; partial fulfillment lands in slice 3 +. */
    quantityFulfilled: Type.Number({ minimum: 0 }),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type OrderLineItem = Static<typeof OrderLineItem>

// ─── Order ──────────────────────────────────────────────────────────

export const Order = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Human-readable identifier — e.g. "ORD-1042". Project-scoped sequence. */
    orderNumber: Type.String(),
    customerId: ApId,
    status: Type.Enum(OrderStatus),
    source: Type.Enum(OrderSource),
    /** Optional FK to the Quote that produced this order. Null for
     *  DIRECT orders and platform-sourced orders. */
    quoteId: Nullable(ApId),

    // ── Money (snapshot at creation; never updated) ────────────
    subtotalCents: Type.Number({ minimum: 0 }),
    discountCents: Type.Number({ minimum: 0 }),
    taxCents: Type.Number({ minimum: 0 }),
    shippingCents: Type.Number({ minimum: 0 }),
    totalCents: Type.Number({ minimum: 0 }),
    currency: Type.String(),

    // ── Addresses (snapshots — see CustomerAddress denorm below) ─
    /** FK to CustomerAddress at order-creation. Null = no shipping
     *  address (digital / service order). */
    shippingAddressId: Nullable(ApId),
    billingAddressId: Nullable(ApId),

    // ── Customer-supplied note (from quote-accept flow) ────────
    customerNote: Nullable(Type.String()),

    // ── Approval gate (decoration / proof sign-off) ────────────
    /** Mirror of the originating Quote.requiresApproval. Snapshotted
     *  here so changing the quote post-accept doesn't retroactively
     *  flip an order's approval requirement. */
    requiresApproval: Type.Boolean(),
    /** Set when the proof is signed off — either by the customer via
     *  the public link or by the operator marking it approved
     *  out-of-band. The forward-fulfillment gate keys off this column. */
    proofApprovedAt: Nullable(Type.String()),
    /** "customer" when approved via the public link, "operator" when
     *  the operator overrode (e.g. customer approved by phone).
     *  Useful for audit + later reporting. */
    proofApprovedBy: Nullable(Type.String()),

    // ── Lifecycle timestamps ───────────────────────────────────
    /** Operator marks payment received OR external integration sets
     *  this when payment confirmation arrives. */
    paidAt: Nullable(Type.String()),
    /** Method the customer paid by: cash / check / wire / card / ach /
     *  stripe / other. Free-form text rather than an enum so the value
     *  set can evolve without a migration. Mirrors the
     *  InvoicePaymentMethod enum values where overlap exists. */
    paymentMethod: Nullable(Type.String()),
    /** Free-form payment reference — check number, wire confirmation,
     *  invoice ID, etc. */
    paymentNote: Nullable(Type.String()),
    fulfilledAt: Nullable(Type.String()),
    shippedAt: Nullable(Type.String()),
    deliveredAt: Nullable(Type.String()),
    cancelledAt: Nullable(Type.String()),
    refundedAt: Nullable(Type.String()),
    /** Free-form note when cancelling / refunding, for the audit trail. */
    cancellationReason: Nullable(Type.String()),
    /** Operator-only private memory on the order — never sent to the
     *  customer. "Called Tuesday", "rush — needs Sat", etc. Distinct
     *  from customerNote (customer-facing) and cancellationReason
     *  (audit trail). */
    internalNote: Nullable(Type.String()),

    // ── Tracking / fulfillment refs (slice 3+ populates) ───────
    /** Carrier name (UPS, USPS, FedEx, DHL, etc.) */
    carrier: Nullable(Type.String()),
    trackingNumber: Nullable(Type.String()),
    /** Carrier-specific tracking URL. Computed from carrier + number
     *  by the service when both are set. */
    trackingUrl: Nullable(Type.String()),

    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type Order = Static<typeof Order>

// ─── Request shapes ─────────────────────────────────────────────────

export const OrderListQuery = Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
    cursor: Type.Optional(Type.String()),
    status: Type.Optional(Type.Enum(OrderStatus)),
    source: Type.Optional(Type.Enum(OrderSource)),
    customerId: Type.Optional(ApId),
    search: Type.Optional(Type.String()),
})
export type OrderListQuery = Static<typeof OrderListQuery>

/**
 * Slice 3 — patch shape for editing tracking + customer note. Status
 * transitions are exposed as separate POST endpoints (markPaid,
 * markShipped, etc.) rather than fields on this patch, so the service
 * can validate the source status + run transition-specific side
 * effects (inventory ledger writes) atomically.
 */
/**
 * Optional payload on `POST /orders/:id/mark-paid`. When omitted (or
 * empty), the existing behavior runs — order flips to PAID with no
 * method recorded. Supplying a method + note gives a paper trail
 * without requiring an invoice + payment record dance.
 */
export const MarkOrderPaidRequest = Type.Object({
    paymentMethod: Type.Optional(Nullable(Type.String({ maxLength: 64 }))),
    paymentNote: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
})
export type MarkOrderPaidRequest = Static<typeof MarkOrderPaidRequest>

export const UpdateOrderRequest = Type.Object({
    customerNote: Type.Optional(Nullable(Type.String())),
    internalNote: Type.Optional(Nullable(Type.String({ maxLength: 4000 }))),
    carrier: Type.Optional(Nullable(Type.String({ maxLength: 64 }))),
    trackingNumber: Type.Optional(Nullable(Type.String({ maxLength: 128 }))),
    trackingUrl: Type.Optional(Nullable(Type.String())),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type UpdateOrderRequest = Static<typeof UpdateOrderRequest>

/**
 * Most transitions are zero-arg. Ship carries optional tracking that
 * gets written in the same transaction as the SHIPPED transition +
 * inventory ledger row. Cancel/refund take an optional operator-
 * supplied reason for the audit trail.
 */
export const ShipOrderRequest = Type.Object({
    carrier: Type.Optional(Nullable(Type.String({ maxLength: 64 }))),
    trackingNumber: Type.Optional(Nullable(Type.String({ maxLength: 128 }))),
    trackingUrl: Type.Optional(Nullable(Type.String())),
})
export type ShipOrderRequest = Static<typeof ShipOrderRequest>

export const CancelOrderRequest = Type.Object({
    reason: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
})
export type CancelOrderRequest = Static<typeof CancelOrderRequest>

/**
 * Refund flow chooses whether to restock the items. `restock: true`
 * writes a RETURN_RESTOCK ledger row that re-adds quantity to on-hand;
 * `restock: false` doesn't touch inventory (operator handles damaged
 * goods / non-restockable refunds via manual adjustments).
 */
/**
 * Per-line restock entry — used by the refund flow when the operator
 * is putting only a subset of the order's items back to inventory
 * (e.g. customer returned 2 of 10 shirts, the rest were a print
 * defect and aren't restockable). Quantity must be 1..lineQty; the
 * service rejects values outside that bound.
 */
export const RefundRestockLine = Type.Object({
    lineItemId: ApId,
    quantity: Type.Number({ minimum: 1 }),
})
export type RefundRestockLine = Static<typeof RefundRestockLine>

export const RefundOrderRequest = Type.Object({
    reason: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
    /**
     * Whole-order restock flag — legacy convenience. When true and
     * `restockLines` is omitted, every line's full quantity is
     * restocked. Ignored when `restockLines` is provided (the
     * per-line spec wins).
     */
    restock: Type.Boolean(),
    /**
     * Optional per-line restock spec. When set, exactly these lines
     * (and quantities) are restocked — useful for partial returns.
     * Lines not in the array are NOT restocked, regardless of the
     * `restock` flag.
     */
    restockLines: Type.Optional(Type.Array(RefundRestockLine)),
})
export type RefundOrderRequest = Static<typeof RefundOrderRequest>

/**
 * Aggregate row for "what does this customer reliably buy" — used by
 * the Most Purchased section on the customer detail page. Grouped by
 * the line's productId when present, with a synthetic null-product
 * grouping for custom (non-catalog) lines.
 *
 * Excludes CANCELLED + REFUNDED orders so the totals reflect real
 * captured sales — matches the LTV stats card's accounting.
 */
export const CustomerTopProduct = Type.Object({
    productId: Nullable(ApId),
    name: Type.String(),
    sku: Nullable(Type.String()),
    totalQuantity: Type.Number(),
    lineCount: Type.Number(),
    totalCents: Type.Number(),
    currency: Type.String(),
    lastOrderedAt: Type.String(),
})
export type CustomerTopProduct = Static<typeof CustomerTopProduct>
