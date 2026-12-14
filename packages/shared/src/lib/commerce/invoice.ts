import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

// ─── Enums ───────────────────────────────────────────────────────────

export enum InvoiceStatus {
    /** Operator-editable. Not sent to the customer yet. */
    DRAFT = 'draft',
    /** Sent to the customer. Public payment URL is live. Awaiting payment. */
    SENT = 'sent',
    /** At least one payment recorded but `amountPaidCents < totalCents`.
     *  Common for deposits and milestone billing on big print jobs. */
    PARTIALLY_PAID = 'partially_paid',
    /** Full balance paid. Linked Order auto-transitions to PAID when this
     *  invoice flips to PAID. */
    PAID = 'paid',
    /** Past `dueDate` without full payment. Computed lazily on read; flips
     *  back to SENT/PARTIALLY_PAID if a payment lands. */
    OVERDUE = 'overdue',
    /** Operator cancelled the invoice. Public link stops working. */
    VOIDED = 'voided',
}

/**
 * How a payment was received. v1 captures the operator's manual mark
 * (cash/check/wire/card-on-file). Stripe Checkout integration in
 * slice 8 (or 3.5b) adds STRIPE which carries a payment_intent id.
 */
export enum InvoicePaymentMethod {
    CASH = 'cash',
    CHECK = 'check',
    WIRE = 'wire',
    CARD = 'card',
    ACH = 'ach',
    /** Customer paid via the public Stripe Checkout flow. Carries
     *  metadata.stripePaymentIntentId. v1 placeholder — wired in slice 8. */
    STRIPE = 'stripe',
    /** Catch-all for offline / barter / venmo / cashapp / etc. */
    OTHER = 'other',
}

// ─── InvoicePayment ─────────────────────────────────────────────────

export const InvoicePayment = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    invoiceId: ApId,
    amountCents: Type.Number({ minimum: 1 }),
    method: Type.Enum(InvoicePaymentMethod),
    /** When the payment was received (operator-supplied for offline,
     *  webhook timestamp for Stripe). May predate `created` on
     *  back-dated entries. */
    receivedAt: Type.String(),
    /** Free-form note — check number, last-4, "deposit for July run", etc. */
    note: Nullable(Type.String()),
    createdByUserId: Nullable(ApId),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type InvoicePayment = Static<typeof InvoicePayment>

// ─── Invoice ───────────────────────────────────────────────────────

export const Invoice = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Human-readable identifier — e.g. "INV-1042". Project-scoped sequence. */
    invoiceNumber: Type.String(),
    /** FK to Order. Required — invoices in v1 always bill against an order.
     *  Future: standalone invoices for retainer / one-off services without
     *  an order document. */
    orderId: ApId,
    /** Denormalized from order at create time so the invoice is self-
     *  contained (totals don't shift if the order is somehow modified). */
    customerId: ApId,
    status: Type.Enum(InvoiceStatus),

    /** Money — denormalized snapshot from the order at invoice creation.
     *  Doesn't change after the invoice is sent (refunds / overpayments
     *  recorded as InvoicePayment rows with negative amount or as new
     *  invoice docs). */
    subtotalCents: Type.Number({ minimum: 0 }),
    discountCents: Type.Number({ minimum: 0 }),
    taxCents: Type.Number({ minimum: 0 }),
    shippingCents: Type.Number({ minimum: 0 }),
    totalCents: Type.Number({ minimum: 0 }),
    /** Sum of `amountCents` across InvoicePayment rows. Denormalized for
     *  fast list rendering; recomputed inside the service on each
     *  payment write. */
    amountPaidCents: Type.Number({ minimum: 0 }),
    /** `totalCents - amountPaidCents`. Denormalized — same recompute path. */
    amountDueCents: Type.Number(),
    currency: Type.String(),

    // ── Customer-facing acceptance ─────────────────────────────
    /** Random 64-char hex token gating the public payment page. Rotated
     *  on every operator-initiated SEND so an older link can't be
     *  replayed against an updated invoice. */
    paymentToken: Type.String(),
    /** Operator-set due date. Required at send. */
    dueDate: Nullable(Type.String()),

    // ── Operator-authored copy ─────────────────────────────────
    /** Optional public title shown on the payment page. */
    title: Nullable(Type.String()),
    /** Markdown shown above line items on the payment page. */
    notes: Nullable(Type.String()),
    /** Optional payment-instructions block (wire details, "Make checks
     *  payable to ...", etc.). */
    paymentInstructions: Nullable(Type.String()),

    // ── Lifecycle timestamps ───────────────────────────────────
    sentAt: Nullable(Type.String()),
    paidAt: Nullable(Type.String()),
    voidedAt: Nullable(Type.String()),

    createdByUserId: Nullable(ApId),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type Invoice = Static<typeof Invoice>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreateInvoiceFromOrderRequest = Type.Object({
    orderId: ApId,
    title: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    notes: Type.Optional(Nullable(Type.String())),
    paymentInstructions: Type.Optional(Nullable(Type.String())),
    /** When omitted, service defaults to 30 days out. */
    dueDate: Type.Optional(Nullable(Type.String())),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type CreateInvoiceFromOrderRequest = Static<typeof CreateInvoiceFromOrderRequest>

export const UpdateInvoiceRequest = Type.Object({
    title: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    notes: Type.Optional(Nullable(Type.String())),
    paymentInstructions: Type.Optional(Nullable(Type.String())),
    dueDate: Type.Optional(Nullable(Type.String())),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type UpdateInvoiceRequest = Static<typeof UpdateInvoiceRequest>

export const InvoiceListQuery = Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
    cursor: Type.Optional(Type.String()),
    status: Type.Optional(Type.Enum(InvoiceStatus)),
    customerId: Type.Optional(ApId),
    orderId: Type.Optional(ApId),
    search: Type.Optional(Type.String()),
})
export type InvoiceListQuery = Static<typeof InvoiceListQuery>

export const RecordPaymentRequest = Type.Object({
    amountCents: Type.Number({ minimum: 1 }),
    method: Type.Enum(InvoicePaymentMethod),
    /** ISO-8601. Defaults to now() when omitted. */
    receivedAt: Type.Optional(Type.String()),
    note: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type RecordPaymentRequest = Static<typeof RecordPaymentRequest>

// ─── Public payment page payload ────────────────────────────────────

/**
 * Subset of Invoice + Order line items + customer/address context safe
 * for the unauthenticated `/v1/public/invoices/:token` endpoint.
 * Excludes paymentToken (customer already has it), internal IDs,
 * `createdByUserId`. Payments-to-date list lets the customer see
 * what's been recorded against the invoice.
 */
export const PublicInvoiceView = Type.Object({
    id: ApId,
    invoiceNumber: Type.String(),
    status: Type.Enum(InvoiceStatus),
    title: Nullable(Type.String()),
    notes: Nullable(Type.String()),
    paymentInstructions: Nullable(Type.String()),
    subtotalCents: Type.Number(),
    discountCents: Type.Number(),
    taxCents: Type.Number(),
    shippingCents: Type.Number(),
    totalCents: Type.Number(),
    amountPaidCents: Type.Number(),
    amountDueCents: Type.Number(),
    currency: Type.String(),
    dueDate: Nullable(Type.String()),
    sentAt: Nullable(Type.String()),
    paidAt: Nullable(Type.String()),
    customerDisplayName: Type.String(),
    shippingAddressFormatted: Nullable(Type.String()),
    billingAddressFormatted: Nullable(Type.String()),
    businessName: Nullable(Type.String()),
    /** Snapshot of order line items at view time. Not stored on the
     *  Invoice — fetched live from the underlying Order so price
     *  changes after invoice-create don't appear (Order line items
     *  are themselves frozen at order-creation per slice 2). */
    lineItems: Type.Array(Type.Object({
        id: ApId,
        /** Catalog product id (null for custom lines). The public payment
         *  page groups consecutive variants of the same product into a
         *  single card so multi-variant orders read as "Premium Tee — 24
         *  units / 6 variants" instead of an exploded flat list. */
        productId: Nullable(ApId),
        sku: Nullable(Type.String()),
        name: Type.String(),
        description: Nullable(Type.String()),
        quantity: Type.Number(),
        unitPriceCents: Type.Number(),
        lineSubtotalCents: Type.Number(),
        imageUrl: Nullable(Type.String()),
    })),
    /** Past payments against this invoice. Customer-visible so they
     *  see deposits / partial payments they've already made. */
    payments: Type.Array(Type.Object({
        id: ApId,
        amountCents: Type.Number(),
        method: Type.Enum(InvoicePaymentMethod),
        receivedAt: Type.String(),
        note: Nullable(Type.String()),
    })),
})
export type PublicInvoiceView = Static<typeof PublicInvoiceView>

// ─── Send response (with email delivery status) ─────────────────────

/**
 * Mirrors the QuoteEmailDeliveryStatus pattern — same four outcomes
 * with the same operator-visible semantics so the UI uses one toast
 * dispatcher across both invoice and quote send flows.
 */
export enum InvoiceEmailDeliveryStatus {
    SENT = 'sent',
    SKIPPED_NO_CUSTOMER_EMAIL = 'skipped_no_customer_email',
    SKIPPED_EMAIL_NOT_CONFIGURED = 'skipped_email_not_configured',
    FAILED = 'failed',
}

/**
 * Combines the rotated-token Invoice with the email-delivery outcome.
 * UI always renders the link (operator copies + pastes if email path
 * failed) and emits a delivery-keyed toast.
 */
export const SendInvoiceResponse = Type.Object({
    invoice: Invoice,
    emailDelivery: Type.Enum(InvoiceEmailDeliveryStatus),
    deliveredTo: Nullable(Type.String()),
})
export type SendInvoiceResponse = Static<typeof SendInvoiceResponse>
