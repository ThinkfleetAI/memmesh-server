import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Receipt OCR + categorization.
 *
 * Operators photograph receipts (MMS-first; web upload as fallback). The
 * inbound image is OCR'd by Claude vision and categorized to a Schedule C
 * line so the operator can hit "approve" and have it land in QuickBooks
 * (via the existing Activepieces piece) or a CSV export. The flow:
 *
 *   PENDING → PROCESSING → NEEDS_REVIEW → APPROVED → EXPORTED
 *
 * Failures land at NEEDS_REVIEW with an errorMessage so the operator can
 * fix the fields by hand. We never auto-export — the human signs off.
 */

export enum ReceiptSource {
    MMS = 'mms',
    UPLOAD = 'upload',
    EMAIL = 'email',
    API = 'api',
}

export enum ReceiptStatus {
    PENDING = 'pending',
    PROCESSING = 'processing',
    NEEDS_REVIEW = 'needs_review',
    APPROVED = 'approved',
    REJECTED = 'rejected',
    EXPORTED = 'exported',
}

/**
 * IRS Schedule C expense lines (Form 1040 Schedule C, lines 8–27 + Part V).
 * Values are stable keys we can map to QuickBooks accounts via the operator's
 * existing chart-of-accounts mapping.
 */
export enum ScheduleCCategory {
    ADVERTISING = 'advertising',
    CAR_AND_TRUCK = 'car_and_truck',
    COMMISSIONS_AND_FEES = 'commissions_and_fees',
    CONTRACT_LABOR = 'contract_labor',
    DEPRECIATION = 'depreciation',
    EMPLOYEE_BENEFITS = 'employee_benefits',
    INSURANCE = 'insurance',
    INTEREST_MORTGAGE = 'interest_mortgage',
    INTEREST_OTHER = 'interest_other',
    LEGAL_AND_PROFESSIONAL = 'legal_and_professional',
    OFFICE_EXPENSE = 'office_expense',
    PENSION_PROFIT_SHARING = 'pension_profit_sharing',
    RENT_VEHICLES_EQUIPMENT = 'rent_vehicles_equipment',
    RENT_OTHER = 'rent_other',
    REPAIRS_AND_MAINTENANCE = 'repairs_and_maintenance',
    SUPPLIES = 'supplies',
    TAXES_AND_LICENSES = 'taxes_and_licenses',
    TRAVEL = 'travel',
    MEALS = 'meals',
    UTILITIES = 'utilities',
    WAGES = 'wages',
    OTHER = 'other',
}

export const ReceiptLineItem = Type.Object({
    description: Type.String(),
    quantity: Nullable(Type.Number()),
    unitPrice: Nullable(Type.Number()),
    amount: Type.Number(),
})
export type ReceiptLineItem = Static<typeof ReceiptLineItem>

export const ExpenseReceipt = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Optional — when the receipt arrived via MMS we link the customer who texted it. */
    customerId: Nullable(ApId),
    submittedByUserId: Nullable(ApId),
    source: Type.Enum(ReceiptSource),
    /** Phone number that texted the receipt (only set when source=mms). */
    submitterPhone: Nullable(Type.String()),

    /** Original image URL — Twilio media URL for MMS, S3/etc for upload. */
    imageUrl: Type.String(),
    thumbnailUrl: Nullable(Type.String()),
    /** MIME type for sanity-check before sending to Claude. */
    contentType: Nullable(Type.String()),

    status: Type.Enum(ReceiptStatus),

    // ─── OCR / structured fields ────────────────────────────────
    vendor: Nullable(Type.String()),
    vendorAddress: Nullable(Type.String()),
    transactionDate: Nullable(Type.String()),
    totalAmount: Nullable(Type.Number()),
    taxAmount: Nullable(Type.Number()),
    tipAmount: Nullable(Type.Number()),
    currency: Nullable(Type.String()),
    paymentMethod: Nullable(Type.String()),
    last4: Nullable(Type.String()),
    /** Type.Union with Type.Null, not Nullable() — AJV strict mode rejects
     * `{anyOf: [...], nullable: true}` for arrays/enums because there's no
     * sibling `type:` field. The Union form is unambiguous JSON Schema. */
    lineItems: Type.Union([Type.Array(ReceiptLineItem), Type.Null()]),

    // ─── Categorization ─────────────────────────────────────────
    category: Type.Union([Type.Enum(ScheduleCCategory), Type.Null()]),
    /** 0..1 confidence reported by the categorizer — drives the "needs review" gate. */
    categoryConfidence: Nullable(Type.Number()),
    /** Operator-supplied free text — required for the meals deduction; optional otherwise. */
    businessPurpose: Nullable(Type.String()),
    notes: Nullable(Type.String()),

    // ─── Workflow / export ──────────────────────────────────────
    approvedAt: Nullable(Type.String()),
    approvedByUserId: Nullable(ApId),
    rejectedAt: Nullable(Type.String()),
    exportedAt: Nullable(Type.String()),
    /** Where it went — quickbooks / csv / external_url. Free string for now. */
    exportedTo: Nullable(Type.String()),
    /** Reference id back to the destination system (QB transaction id, CSV batch id…). */
    exportedRef: Nullable(Type.String()),

    errorMessage: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type ExpenseReceipt = Static<typeof ExpenseReceipt>

export const CreateReceiptRequest = Type.Object({
    imageUrl: Type.String({ minLength: 1, maxLength: 2048 }),
    contentType: Type.Optional(Type.String({ maxLength: 64 })),
    customerId: Type.Optional(ApId),
    submitterPhone: Type.Optional(Type.String({ maxLength: 32 })),
    source: Type.Optional(Type.Enum(ReceiptSource)),
    notes: Type.Optional(Type.String({ maxLength: 1000 })),
    /** Skip OCR — useful for tests or when the operator entered everything manually. */
    skipOcr: Type.Optional(Type.Boolean()),
})
export type CreateReceiptRequest = Static<typeof CreateReceiptRequest>

export const UpdateReceiptRequest = Type.Object({
    vendor: Type.Optional(Nullable(Type.String({ maxLength: 200 }))),
    vendorAddress: Type.Optional(Nullable(Type.String({ maxLength: 400 }))),
    transactionDate: Type.Optional(Nullable(Type.String())),
    totalAmount: Type.Optional(Nullable(Type.Number())),
    taxAmount: Type.Optional(Nullable(Type.Number())),
    tipAmount: Type.Optional(Nullable(Type.Number())),
    currency: Type.Optional(Nullable(Type.String({ maxLength: 8 }))),
    paymentMethod: Type.Optional(Nullable(Type.String({ maxLength: 64 }))),
    last4: Type.Optional(Nullable(Type.String({ maxLength: 8 }))),
    lineItems: Type.Optional(Type.Union([Type.Array(ReceiptLineItem), Type.Null()])),
    category: Type.Optional(Type.Union([Type.Enum(ScheduleCCategory), Type.Null()])),
    businessPurpose: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    notes: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
})
export type UpdateReceiptRequest = Static<typeof UpdateReceiptRequest>

export const ListReceiptsQuery = Type.Object({
    status: Type.Optional(Type.Enum(ReceiptStatus)),
    customerId: Type.Optional(ApId),
    category: Type.Optional(Type.Enum(ScheduleCCategory)),
    fromDate: Type.Optional(Type.String()),
    toDate: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
    cursor: Type.Optional(Type.String()),
})
export type ListReceiptsQuery = Static<typeof ListReceiptsQuery>

export const ApproveReceiptRequest = Type.Object({
    /** Optional override fields — operator can patch and approve in one call. */
    patch: Type.Optional(UpdateReceiptRequest),
})
export type ApproveReceiptRequest = Static<typeof ApproveReceiptRequest>

export const ExportReceiptsRequest = Type.Object({
    /** Restrict export — defaults to "all approved unexported". */
    fromDate: Type.Optional(Type.String()),
    toDate: Type.Optional(Type.String()),
    category: Type.Optional(Type.Enum(ScheduleCCategory)),
    /** Mark exported when set — set to false to preview without claiming the rows. */
    markExported: Type.Optional(Type.Boolean()),
})
export type ExportReceiptsRequest = Static<typeof ExportReceiptsRequest>
