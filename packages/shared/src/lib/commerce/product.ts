import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

// ─── Enums ───────────────────────────────────────────────────────────

export enum ProductStatus {
    DRAFT = 'draft',
    ACTIVE = 'active',
    ARCHIVED = 'archived',
}

export enum ProductType {
    /** Tangible item shipped to a customer. */
    PHYSICAL = 'physical',
    /** Downloadable file or digital license. No shipping or inventory. */
    DIGITAL = 'digital',
    /** Time-based offering (consultation, appointment, install). No inventory. */
    SERVICE = 'service',
    /** Composite of other Products sold as one. */
    BUNDLE = 'bundle',
}

/**
 * Where the canonical inventory count for this product lives.
 *
 * Operators pick the master at product creation. Sync flows fan-out
 * writes from master → other connected platforms; non-master platforms
 * are observed but never written back to from a different master's
 * authority. Drift between master and slaves is surfaced as a
 * reconcile-prompt, never silently resolved.
 *
 * Default `GROWTH_OS` means the platform itself is the source of truth —
 * appropriate for businesses that take orders directly through the
 * platform (quotes, in-person sales, B2B) and may also list to
 * external channels.
 */
export enum InventoryMasterPlatform {
    GROWTH_OS = 'growth_os',
    SHOPIFY = 'shopify',
    WOOCOMMERCE = 'woocommerce',
    BIGCOMMERCE = 'bigcommerce',
    SQUARE = 'square',
    ETSY = 'etsy',
    AMAZON = 'amazon',
}

export enum ProductImageKind {
    /** Operator-uploaded source image — typically a product photo or a
     *  blank-product mockup ready to be decorated. */
    RAW = 'raw',
    /** Result of the Decorate flow — a base image with one or more
     *  overlay assets composited on top (designs, text, photos).
     *  Re-editable when `decorationAssets` metadata is present. */
    DECORATED = 'decorated',
    /** Result of the Scene Compositing flow — a (typically decorated)
     *  product placed on a model or in a lifestyle scene via AI. */
    SCENE_COMPOSITED = 'scene_composited',
}

// ─── Decoration metadata (re-editable) ──────────────────────────────

/**
 * Overlay placed on a base image during the Decorate flow. Stored on
 * `ProductImage.decorationAssets` so the operator can re-open the
 * decorator and tweak placement later. Generic across all decoration
 * verticals — apparel print, embroidery, sign-making, mug printing,
 * photo gifts, sticker design — none of these need print-specific
 * fields here. Vertical-specific concerns (DPI checks, stitch counts,
 * etc.) live in operator-configurable validation rules, not the
 * primitive itself.
 */
export const DecorationOverlay = Type.Object({
    /** Stable id within the layer stack. */
    id: Type.String(),
    /** Source asset URL (uploaded design, generated image, text-as-image). */
    assetUrl: Type.String(),
    /** Optional reference back to a saved asset library entry, so
     *  multiple decorations can share + update one source asset. */
    assetId: Type.Optional(Nullable(ApId)),
    /** Display name shown in the layer panel. */
    label: Type.Optional(Nullable(Type.String())),
    /** Position and size as fractions [0,1] of the base image. Resolution-
     *  independent — re-renders cleanly at any output size. */
    x: Type.Number(),
    y: Type.Number(),
    width: Type.Number(),
    height: Type.Number(),
    /** Rotation in degrees, clockwise. */
    rotation: Type.Number(),
    /** Stack order; higher = on top. */
    zIndex: Type.Number(),
    /** Operator can lock a layer to prevent accidental edits. */
    locked: Type.Optional(Type.Boolean()),
    /** Free-form per-overlay extras (mirror, blend mode, tint, etc.) so
     *  the editor can grow without schema migrations. */
    style: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type DecorationOverlay = Static<typeof DecorationOverlay>

export const DecorationMetadata = Type.Object({
    /** The base image being decorated (typically a RAW ProductImage). */
    baseImageUrl: Type.String(),
    /** Original base-image dimensions in pixels — needed to project the
     *  fractional overlay coords back to absolute pixels at render time. */
    baseWidth: Type.Number(),
    baseHeight: Type.Number(),
    overlays: Type.Array(DecorationOverlay),
    /** Operator-named save points within a single decoration session. */
    revisionLabel: Type.Optional(Nullable(Type.String())),
})
export type DecorationMetadata = Static<typeof DecorationMetadata>

// ─── ProductImage ───────────────────────────────────────────────────

export const ProductImage = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    productId: ApId,
    /** Null = applies to the whole product. Set when an image is specific
     *  to one variant (e.g. different shirt color). */
    variantId: Nullable(ApId),
    url: Type.String(),
    altText: Nullable(Type.String()),
    /** Lower = earlier in the gallery. */
    sortOrder: Type.Number(),
    imageKind: Type.Enum(ProductImageKind),
    /** When `imageKind` is DECORATED, this stores the layer stack so the
     *  operator can re-open the decorator. Null on RAW images. Not
     *  guaranteed present on DECORATED rows imported from external
     *  systems (Shopify pull-in won't have layer metadata). */
    decorationAssets: Nullable(DecorationMetadata),
    /** Free-form extras — original source provenance, EXIF, AI-gen prompt, etc. */
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type ProductImage = Static<typeof ProductImage>

// ─── ProductVariant ─────────────────────────────────────────────────

export const ProductVariant = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    productId: ApId,
    /** Stock-keeping unit. Unique within a product. Optional at create time
     *  — service auto-generates one if omitted. */
    sku: Type.String(),
    /** Human-readable variant label, typically derived from `options`
     *  ("Large / Red"). Operator can override. */
    name: Type.String(),
    /** Per-variant axes — `{ size: 'L', color: 'red' }`. Empty object for
     *  single-variant products. */
    options: Type.Record(Type.String(), Type.String()),
    /** Variant-level price overrides the Product's `basePriceCents`. Null
     *  = inherit from Product. */
    priceCents: Nullable(Type.Number({ minimum: 0 })),
    compareAtPriceCents: Nullable(Type.Number({ minimum: 0 })),
    /** Per-variant weight overrides Product weight. Used by shipping
     *  calculators. */
    weightGrams: Nullable(Type.Number({ minimum: 0 })),
    /** Materialized projection of the inventory ledger. Authoritative
     *  source is the ledger; this column is a fast-read denorm. Never
     *  edit directly — write to the ledger instead. */
    quantityOnHand: Type.Number(),
    /** Reserved by open orders / quotes that are pending fulfillment. */
    quantityCommitted: Type.Number(),
    /** Exactly one variant per product is `isDefault: true`. Used when
     *  the product has no real variants (single-SKU products still get
     *  one default variant under the hood). */
    isDefault: Type.Boolean(),
    /** Optional pinned image — falls back to the product's first image. */
    imageId: Nullable(ApId),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type ProductVariant = Static<typeof ProductVariant>

// ─── Product (top level) ────────────────────────────────────────────

export const Product = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Required, free-text, displayed everywhere. */
    name: Type.String(),
    /** Markdown-supported long description. */
    description: Nullable(Type.String()),
    /** URL-safe slug used for marketplace pushes and public-facing
     *  product pages. Auto-generated from `name` when omitted. */
    handle: Nullable(Type.String()),
    /** Product-level SKU — only used when there's a single default
     *  variant; with multiple variants each variant has its own SKU. */
    sku: Nullable(Type.String()),
    productType: Type.Enum(ProductType),
    status: Type.Enum(ProductStatus),
    /** Default price in minor units (cents). Variants can override. */
    basePriceCents: Nullable(Type.Number({ minimum: 0 })),
    compareAtPriceCents: Nullable(Type.Number({ minimum: 0 })),
    /** What we paid for this product (per unit, in cents). The cost
     *  basis for the markup math below — typically a wholesale supplier
     *  price for resellers, raw materials cost for makers, etc. Null
     *  means "no cost recorded" — markup math is hidden in the UI. */
    costCents: Nullable(Type.Number({ minimum: 0 })),
    /** Primary markup percentage applied to `costCents`. Generic across
     *  verticals: apparel resellers see this as their garment markup,
     *  custom-print shops see it as the substrate markup, parts dealers
     *  see it as their parts margin. Stored as a percentage (e.g. 50 =
     *  50%, NOT 0.5). Null defers to a future project-level default. */
    markupPct: Nullable(Type.Number({ minimum: 0 })),
    /** Secondary markup applied to value-add work on top of the base —
     *  for a print shop this is the decoration markup, for an electronics
     *  shop it's the customization/assembly markup, etc. Same units as
     *  `markupPct`. Mostly informational on the product detail; per-line
     *  overrides land in a later slice. */
    customizationMarkupPct: Nullable(Type.Number({ minimum: 0 })),
    /** ISO-4217 — defaults to project currency. */
    currency: Type.String(),
    /** See `InventoryMasterPlatform` for semantics. Drives sync direction. */
    inventoryMasterPlatform: Type.Enum(InventoryMasterPlatform),
    /** Some product types (SERVICE, DIGITAL) don't track stock. False
     *  disables inventory ledger writes for this product. */
    trackInventory: Type.Boolean(),
    /** Default per-unit weight in grams; variants can override. */
    weightGrams: Nullable(Type.Number({ minimum: 0 })),
    /** Free-form vendor / supplier / brand label. */
    vendor: Nullable(Type.String()),
    /** Optional link to the wholesale supplier this product was
     *  imported from (slice 3+). Null for products the operator
     *  authored directly. */
    wholesaleSupplierConnectionId: Nullable(ApId),
    /** The supplier's own product identifier — SKU, style code, item
     *  number, whatever the supplier uses. Used by future adapters to
     *  refresh cost/availability against the supplier API. */
    wholesaleProductRef: Nullable(Type.String()),
    tags: Type.Array(Type.String()),
    /** Free-form extras — used by integrations and platform-specific
     *  fields that don't deserve a top-level column. */
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type Product = Static<typeof Product>

// ─── Request shapes ─────────────────────────────────────────────────

export const CreateProductRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 255 }),
    description: Type.Optional(Nullable(Type.String())),
    handle: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    sku: Type.Optional(Nullable(Type.String({ maxLength: 128 }))),
    productType: Type.Optional(Type.Enum(ProductType)),
    status: Type.Optional(Type.Enum(ProductStatus)),
    basePriceCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    compareAtPriceCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    costCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    markupPct: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    customizationMarkupPct: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    currency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
    inventoryMasterPlatform: Type.Optional(Type.Enum(InventoryMasterPlatform)),
    trackInventory: Type.Optional(Type.Boolean()),
    weightGrams: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    vendor: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    wholesaleSupplierConnectionId: Type.Optional(Nullable(ApId)),
    wholesaleProductRef: Type.Optional(Nullable(Type.String({ maxLength: 128 }))),
    tags: Type.Optional(Type.Array(Type.String())),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type CreateProductRequest = Static<typeof CreateProductRequest>

export const UpdateProductRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    description: Type.Optional(Nullable(Type.String())),
    handle: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    sku: Type.Optional(Nullable(Type.String({ maxLength: 128 }))),
    productType: Type.Optional(Type.Enum(ProductType)),
    status: Type.Optional(Type.Enum(ProductStatus)),
    basePriceCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    compareAtPriceCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    costCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    markupPct: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    customizationMarkupPct: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    currency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
    inventoryMasterPlatform: Type.Optional(Type.Enum(InventoryMasterPlatform)),
    trackInventory: Type.Optional(Type.Boolean()),
    weightGrams: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    vendor: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    wholesaleSupplierConnectionId: Type.Optional(Nullable(ApId)),
    wholesaleProductRef: Type.Optional(Nullable(Type.String({ maxLength: 128 }))),
    tags: Type.Optional(Type.Array(Type.String())),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type UpdateProductRequest = Static<typeof UpdateProductRequest>

export const ProductListQuery = Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
    cursor: Type.Optional(Type.String()),
    status: Type.Optional(Type.Enum(ProductStatus)),
    productType: Type.Optional(Type.Enum(ProductType)),
    search: Type.Optional(Type.String()),
    tag: Type.Optional(Type.String()),
    /** Filter by wholesale source: a specific supplier connection id,
     *  the sentinel string `'none'` (operator-authored — no supplier
     *  set), or omit for all products. Lets the operator pivot the
     *  list when they buy from multiple wholesalers. */
    wholesaleSupplierConnectionId: Type.Optional(Type.String()),
})
export type ProductListQuery = Static<typeof ProductListQuery>

export const CreateProductVariantRequest = Type.Object({
    productId: ApId,
    sku: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    options: Type.Optional(Type.Record(Type.String(), Type.String())),
    priceCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    compareAtPriceCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    weightGrams: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    isDefault: Type.Optional(Type.Boolean()),
    imageId: Type.Optional(Nullable(ApId)),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type CreateProductVariantRequest = Static<typeof CreateProductVariantRequest>

export const UpdateProductVariantRequest = Type.Object({
    sku: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    options: Type.Optional(Type.Record(Type.String(), Type.String())),
    priceCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    compareAtPriceCents: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    weightGrams: Type.Optional(Nullable(Type.Number({ minimum: 0 }))),
    isDefault: Type.Optional(Type.Boolean()),
    imageId: Type.Optional(Nullable(ApId)),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type UpdateProductVariantRequest = Static<typeof UpdateProductVariantRequest>

export const CreateProductImageRequest = Type.Object({
    productId: ApId,
    variantId: Type.Optional(Nullable(ApId)),
    url: Type.String({ minLength: 1 }),
    altText: Type.Optional(Nullable(Type.String())),
    sortOrder: Type.Optional(Type.Number()),
    imageKind: Type.Optional(Type.Enum(ProductImageKind)),
    decorationAssets: Type.Optional(Nullable(DecorationMetadata)),
    metadata: Type.Optional(Nullable(Type.Record(Type.String(), Type.Unknown()))),
})
export type CreateProductImageRequest = Static<typeof CreateProductImageRequest>
