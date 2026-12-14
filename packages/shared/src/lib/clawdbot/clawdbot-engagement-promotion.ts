import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Types of discount values stored for a promotion. External systems own
 * the actual generation — we just track what was used and whether it was
 * redeemed so we can learn engagement patterns and attribute conversions.
 */
export enum PromotionDiscountType {
    PERCENTAGE = 'percentage',
    FIXED_AMOUNT = 'fixed_amount',
    BOGO = 'bogo',
    FREE_ITEM = 'free_item',
    OTHER = 'other',
}

/**
 * Record of a promotion code sent to a contact via an engagement flow.
 *
 * Created when a flow writes back after calling an external promo API
 * and sending the message. Updated (once) when the external POS/checkout
 * reports a redemption.
 *
 * This table is thin on purpose — we don't own code generation. The
 * value is in the linkage: promotion → contact → engagement execution
 * → conversion attribution → memory extraction ("customer responds to
 * percentage discounts within 24h").
 */
export const ClawdbotEngagementPromotion = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    contactId: ApId,
    /** Optional — links the promo back to the rule execution that sent it */
    engagementExecutionId: Nullable(Type.String()),
    /** The actual code customers use (e.g. "PIZZA20") */
    promoCode: Type.String(),
    /** Origin system — e.g. "shopify", "square", "custom_promo_api" */
    source: Nullable(Type.String()),
    discountType: Nullable(Type.Enum(PromotionDiscountType)),
    /** Numeric value in the discount type's unit (20 for 20%, 10 for $10 off) */
    discountValue: Nullable(Type.Number()),
    expiresAt: Nullable(Type.String()),
    sentAt: Type.String(),
    redeemedAt: Nullable(Type.String()),
    metadata: Nullable(Type.Unknown()),
})
export type ClawdbotEngagementPromotion = Static<typeof ClawdbotEngagementPromotion>

export const CreateEngagementPromotionRequest = Type.Object({
    contactId: Type.String(),
    engagementExecutionId: Type.Optional(Type.String()),
    promoCode: Type.String({ minLength: 1 }),
    source: Type.Optional(Type.String()),
    discountType: Type.Optional(Type.Enum(PromotionDiscountType)),
    discountValue: Type.Optional(Type.Number()),
    expiresAt: Type.Optional(Type.String()),
    metadata: Type.Optional(Type.Unknown()),
})
export type CreateEngagementPromotionRequest = Static<typeof CreateEngagementPromotionRequest>

export const MarkPromotionRedeemedRequest = Type.Object({
    redeemedAt: Type.Optional(Type.String()),
})
export type MarkPromotionRedeemedRequest = Static<typeof MarkPromotionRedeemedRequest>
