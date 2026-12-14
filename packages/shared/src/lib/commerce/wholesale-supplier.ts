import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Wholesale supplier kinds — inbound catalog sources operators buy from
 * before decorating + reselling. Distinct from
 * `CommercePlatformConnection` (which is outbound resale channels like
 * Shopify / Woo / BigCommerce).
 *
 * v1 records connection metadata; v2+ slices add per-kind adapters that
 * actually fetch catalogs over the wire. The GENERIC kind is the
 * universal-CSV escape hatch for "and many others" — see slice 4.
 */
export enum WholesaleSupplierKind {
    SS_ACTIVEWEAR = 'ss_activewear',
    SANMAR = 'sanmar',
    JDS_INDUSTRIES = 'jds_industries',
    /** Universal — operator provides a CSV / spreadsheet. No live API. */
    GENERIC = 'generic',
}

/**
 * Health of a wholesale supplier connection — mirrors
 * CommercePlatformConnectionStatus so the operator UI can reuse the
 * same badge/empty-state patterns.
 */
export enum WholesaleSupplierConnectionStatus {
    /** Last validation succeeded; catalog import is allowed. */
    CONNECTED = 'connected',
    /** Last validation failed; imports blocked until re-validation. */
    ERROR = 'error',
    /** Operator paused without deleting (credentials still cached). */
    DISCONNECTED = 'disconnected',
}

/**
 * Per-project credentials for a wholesale supplier. v1 of this slice
 * just records the connection so the operator can manage it in the
 * UI; v2 adds CSV import against GENERIC; v3+ wires real adapters.
 *
 * Credential shapes are supplier-specific JSONB:
 *   - SS_ACTIVEWEAR: `{ accountNumber: string, apiUsername: string, apiPassword: string }`
 *   - SANMAR: `{ customerNumber: string, sanmarUsername: string, sanmarPassword: string }`
 *   - JDS_INDUSTRIES: `{ accountNumber: string, apiKey: string }`
 *   - GENERIC: `{}` (no credentials needed — operator uploads CSVs)
 *
 * Credentials are stored as raw JSONB; same "treat as sensitive, never
 * log" rule as CommercePlatformConnection. KMS-wrapping is a future
 * hardening pass.
 */
export const WholesaleSupplierConnection = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    kind: Type.Enum(WholesaleSupplierKind),
    /** Operator-facing label. Multiple GENERIC connections per project
     *  are supported (e.g. "Premium tees vendor", "Local screenprint
     *  shop") — uniqueness is per (project, kind, displayName). */
    displayName: Type.String(),
    /** Operator's customer / account number with the supplier. Surfaced
     *  in the connection-list row so the operator recognizes which
     *  vendor account this is. Optional — some suppliers don't issue
     *  one, and the GENERIC kind never does. */
    accountNumber: Nullable(Type.String()),
    credentials: Type.Record(Type.String(), Type.Unknown()),
    status: Type.Enum(WholesaleSupplierConnectionStatus),
    lastValidatedAt: Nullable(Type.String()),
    lastError: Nullable(Type.String()),
    /** Free-form supplier extras — primary warehouse code, default
     *  shipping method, etc. Future adapters will populate this. */
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    createdByUserId: Nullable(ApId),
})
export type WholesaleSupplierConnection = Static<typeof WholesaleSupplierConnection>

/**
 * Public read shape — strips credentials so list endpoints don't leak
 * API keys to operator UI calls.
 */
export const WholesaleSupplierConnectionPublic = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    kind: Type.Enum(WholesaleSupplierKind),
    displayName: Type.String(),
    accountNumber: Nullable(Type.String()),
    status: Type.Enum(WholesaleSupplierConnectionStatus),
    lastValidatedAt: Nullable(Type.String()),
    lastError: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    createdByUserId: Nullable(ApId),
})
export type WholesaleSupplierConnectionPublic = Static<typeof WholesaleSupplierConnectionPublic>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreateWholesaleSupplierConnectionRequest = Type.Object({
    kind: Type.Enum(WholesaleSupplierKind),
    displayName: Type.String({ minLength: 1, maxLength: 255 }),
    accountNumber: Type.Optional(Nullable(Type.String({ maxLength: 64 }))),
    credentials: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type CreateWholesaleSupplierConnectionRequest = Static<typeof CreateWholesaleSupplierConnectionRequest>

export const UpdateWholesaleSupplierConnectionRequest = Type.Object({
    displayName: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    accountNumber: Type.Optional(Nullable(Type.String({ maxLength: 64 }))),
    /** When provided, replaces stored credentials wholesale. Omit to
     *  keep existing credentials (e.g. when only renaming). */
    credentials: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    status: Type.Optional(Type.Enum(WholesaleSupplierConnectionStatus)),
})
export type UpdateWholesaleSupplierConnectionRequest = Static<typeof UpdateWholesaleSupplierConnectionRequest>

export const WholesaleSupplierConnectionListQuery = Type.Object({
    kind: Type.Optional(Type.Enum(WholesaleSupplierKind)),
    status: Type.Optional(Type.Enum(WholesaleSupplierConnectionStatus)),
})
export type WholesaleSupplierConnectionListQuery = Static<typeof WholesaleSupplierConnectionListQuery>

// ─── CSV catalog import (slice 4) ───────────────────────────────────

/**
 * Operator-driven catalog import. The CSV text is parsed server-side
 * with the standard rules (RFC 4180 — comma-separated, double-quote
 * escapes embedded quotes). Required header: `name`. Recommended:
 * `sku` (becomes `wholesaleProductRef` for idempotency), `cost`
 * (becomes `costCents` after dollar→cents conversion).
 *
 * Supported optional headers (case-insensitive):
 *   - sku          → wholesaleProductRef + default variant SKU
 *   - cost         → costCents (accepts "12.50", "$12.50", "12.5")
 *   - description  → description
 *   - vendor       → vendor
 *   - tags         → tags (split by `;` to avoid CSV ambiguity)
 *   - weight_grams → weightGrams
 *
 * Re-importing the same CSV is idempotent: rows whose `sku` matches
 * an existing product for this supplier-connection are skipped
 * (counted under `skippedExisting`) so the operator can re-run after
 * editing without doubling the catalog.
 */
export const ImportCatalogCsvRequest = Type.Object({
    /** Raw CSV text including the header row. Hard cap of ~5MB
     *  enforced server-side to keep memory bounded. */
    csv: Type.String({ minLength: 1 }),
    /** When true, products are created in DRAFT status (operator
     *  reviews before publishing). False creates them ACTIVE. */
    asDraft: Type.Optional(Type.Boolean()),
})
export type ImportCatalogCsvRequest = Static<typeof ImportCatalogCsvRequest>

export const ImportCatalogCsvResult = Type.Object({
    /** Number of products successfully created. */
    created: Type.Number(),
    /** Rows skipped because a product with the same sku already exists
     *  under this supplier connection. */
    skippedExisting: Type.Number(),
    /** Rows that failed validation (missing name, malformed cost,
     *  etc.). Each carries a 1-based row index + a short message
     *  so the operator can fix and re-import. */
    errors: Type.Array(Type.Object({
        row: Type.Number(),
        message: Type.String(),
    })),
    /** IDs of the products created — useful for the UI to link out
     *  to "view the imported products" after the import. */
    createdProductIds: Type.Array(Type.String()),
})
export type ImportCatalogCsvResult = Static<typeof ImportCatalogCsvResult>
