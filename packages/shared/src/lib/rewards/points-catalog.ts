import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * RewardsCatalog — Phase 4 of Rewards.
 *
 * Operator-defined catalog of items customers can redeem points for.
 * Distinct from Promotion (operator-minted discount codes — that
 * shows up under /v1/projects/:projectId/promotions). A catalog item
 * is "300 points for a free coffee" or "5000 points for a branded
 * tote bag" — the redemption deducts points, and the operator
 * fulfills the item out-of-band in v1 (mint-a-Promotion on redeem
 * is Phase 4-extended).
 *
 * Why both? Promotion = code-driven (clicked link, attribution
 * loop, no points required). Catalog = points-driven (the customer
 * spends balance, no code needed). Same loyalty system, different
 * customer journeys.
 */

export enum PointsCatalogItemKind {
    /** Operator fulfills the redemption externally (free coffee at
     *  the register, branded merch shipped manually, etc.). We
     *  deduct points and record the redemption event; the operator's
     *  POS / fulfillment workflow handles the rest. */
    EXTERNAL = 'external',
    /** Reserved for Phase 4-extended: redemption mints a Promotion
     *  entry with a code the customer can use online. Not yet
     *  implemented — items with this kind error on redeem. */
    PROMOTION_CODE = 'promotion_code',
}

export const PointsCatalogItem = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String({ minLength: 1, maxLength: 120 }),
    /** Customer-facing description shown on the redemption surface. */
    description: Nullable(Type.String({ maxLength: 1000 })),
    /** Points required to redeem this item. Validated against the
     *  contact's currentBalance at redemption time. */
    pointsCost: Type.Number({ minimum: 1, maximum: 10000000 }),
    /** Disabled items don't appear in customer-facing lists and refuse
     *  redemption (so an operator pulling stock doesn't have to delete
     *  the row). */
    enabled: Type.Boolean(),
    kind: Type.Enum(PointsCatalogItemKind),
    /** Optional cap on total redemptions across all customers. null =
     *  unlimited. Useful for limited-stock items ("first 100 redeemers
     *  get the special edition mug"). */
    inventoryLimit: Nullable(Type.Number({ minimum: 0, maximum: 10000000 })),
    /** Denormalized count of completed redemptions — checked against
     *  inventoryLimit at redeem time so we don't oversell. */
    inventoryRedeemed: Type.Number({ minimum: 0 }),
    /** Optional tier-gating — contact's currentTierId must be in this
     *  list (or null for items available to all tiers). Lets operators
     *  reserve premium catalog items for Gold/Platinum members. */
    requiredTierIds: Nullable(Type.Array(ApId, { maxItems: 32 })),
    /** Optional thumbnail URL for the customer-facing item card. */
    imageUrl: Nullable(Type.String({ maxLength: 500 })),
    /** Free-form metadata for operator extensibility (SKU, internal
     *  notes, fulfillment_endpoint, etc.). */
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type PointsCatalogItem = Static<typeof PointsCatalogItem>

export const CreatePointsCatalogItemRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 120 }),
    description: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
    pointsCost: Type.Number({ minimum: 1, maximum: 10000000 }),
    enabled: Type.Optional(Type.Boolean()),
    kind: Type.Optional(Type.Enum(PointsCatalogItemKind)),
    inventoryLimit: Type.Optional(Nullable(Type.Number({ minimum: 0, maximum: 10000000 }))),
    requiredTierIds: Type.Optional(Nullable(Type.Array(ApId, { maxItems: 32 }))),
    imageUrl: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type CreatePointsCatalogItemRequest = Static<typeof CreatePointsCatalogItemRequest>

export const UpdatePointsCatalogItemRequest = Type.Partial(CreatePointsCatalogItemRequest)
export type UpdatePointsCatalogItemRequest = Static<typeof UpdatePointsCatalogItemRequest>

export const RedeemCatalogItemRequest = Type.Object({
    contactId: ApId,
    /** Optional operator note recorded on the resulting PointsTransaction
     *  (e.g. fulfillment reference number, manual note). */
    note: Type.Optional(Type.String({ maxLength: 280 })),
})
export type RedeemCatalogItemRequest = Static<typeof RedeemCatalogItemRequest>

export const RedeemCatalogItemResponse = Type.Object({
    itemId: ApId,
    contactId: ApId,
    pointsCharged: Type.Number(),
    newBalance: Type.Number(),
    transactionId: ApId,
})
export type RedeemCatalogItemResponse = Static<typeof RedeemCatalogItemResponse>
