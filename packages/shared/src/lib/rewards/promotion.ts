import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { PromotionDiscountType } from '../clawdbot/clawdbot-engagement-promotion'

// Re-export so consumers of @activepieces/shared/rewards can import the
// discount-type enum without crossing module boundaries.
export { PromotionDiscountType } from '../clawdbot/clawdbot-engagement-promotion'

/**
 * Promotion — first-class promo code entity.
 *
 * Phase 1 of the Rewards initiative. Replaces the operator-delegated
 * promo provider flow as the primary path for code minting + tracking,
 * while keeping that flow as an escape hatch for projects that need to
 * mirror codes from external systems (Shopify, etc.).
 *
 * The platform's /c/:code redirect endpoint validates against this
 * table, records a contact_event of type PROMOTION_REDEEMED on hit,
 * and bounces the customer to the project's redemptionFallbackUrl
 * (typically the cart with the code pre-applied).
 *
 * Why first-class:
 *   - Lattice gains an attribution signal it currently lacks (we know
 *     when a winback actually converts, not just whether it sent)
 *   - Engagement rules can mint per-recipient codes without operator
 *     external infrastructure
 *   - Tier-aware perks (Phase 2) need a promotion entity to attach to
 *   - Cross-channel reuse: same Promotion can be referenced from
 *     campaigns, engagement rules, message templates, landing pages
 */

export enum PromotionStatus {
    /** Active and redeemable. */
    ACTIVE = 'active',
    /** Past validUntil — redemptions rejected. */
    EXPIRED = 'expired',
    /** Operator-paused — can be re-activated. */
    PAUSED = 'paused',
    /** Soft-deleted; excluded from default lists but retained for audit. */
    ARCHIVED = 'archived',
}

export enum PromotionSourceType {
    /** Operator created via the Promotions admin page. */
    MANUAL = 'manual',
    /** Auto-minted by an engagement rule firing. */
    ENGAGEMENT_RULE = 'engagement_rule',
    /** Auto-minted by Lattice for an operator-driven Send winback. */
    LATTICE_WINBACK = 'lattice_winback',
    /** Synced from an external system (Shopify Discounts, etc.) */
    EXTERNAL_SYNC = 'external_sync',
}

export const Promotion = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** The code the customer types or receives in a URL. Unique per project. */
    code: Type.String({ minLength: 3, maxLength: 64 }),
    description: Nullable(Type.String({ maxLength: 280 })),
    discountType: Type.Enum(PromotionDiscountType),
    /** % when discountType=PERCENT, currency amount when AMOUNT, item count when FREE_ITEM. */
    discountValue: Type.Number({ minimum: 0 }),
    /** ISO 4217 (USD/EUR/etc). Required for AMOUNT, informational for PERCENT. */
    currency: Type.String({ minLength: 3, maxLength: 3 }),
    status: Type.Enum(PromotionStatus),
    /** Optional validity window. validFrom=null means active immediately;
     *  validUntil=null means no expiry. */
    validFrom: Nullable(Type.String()),
    validUntil: Nullable(Type.String()),
    /** Hard ceiling on total redemptions — null = unlimited. */
    maxRedemptions: Nullable(Type.Number({ minimum: 1 })),
    /** Per-contact ceiling — null = unlimited. */
    maxRedemptionsPerContact: Nullable(Type.Number({ minimum: 1 })),
    /** Running tally; incremented atomically by the redirect endpoint. */
    currentRedemptionCount: Type.Number({ minimum: 0 }),
    sourceType: Type.Enum(PromotionSourceType),
    /** FK back to whatever created this. For ENGAGEMENT_RULE: rule id.
     *  For LATTICE_WINBACK: pattern_break event id. Null for MANUAL. */
    sourceRefId: Nullable(Type.String()),
    /** When set, only this contact can redeem (per-recipient codes from
     *  engagement-rule firings). Null = open to anyone with the code. */
    audienceContactId: Nullable(Type.String()),
    /** Per-promotion override for the default project redemptionFallbackUrl
     *  the /c/:code endpoint redirects to. Useful when one promo points
     *  at a special landing page while others go to the default cart. */
    fallbackUrl: Nullable(Type.String({ maxLength: 1024 })),
    metadata: Nullable(Type.Unknown()),
})
export type Promotion = Static<typeof Promotion>

export const CreatePromotionRequest = Type.Object({
    code: Type.String({ minLength: 3, maxLength: 64 }),
    description: Type.Optional(Type.String({ maxLength: 280 })),
    discountType: Type.Enum(PromotionDiscountType),
    discountValue: Type.Number({ minimum: 0 }),
    currency: Type.Optional(Type.String({ minLength: 3, maxLength: 3 })),
    validFrom: Type.Optional(Type.String()),
    validUntil: Type.Optional(Type.String()),
    maxRedemptions: Type.Optional(Type.Number({ minimum: 1 })),
    maxRedemptionsPerContact: Type.Optional(Type.Number({ minimum: 1 })),
    sourceType: Type.Optional(Type.Enum(PromotionSourceType)),
    sourceRefId: Type.Optional(Type.String()),
    audienceContactId: Type.Optional(Type.String()),
    fallbackUrl: Type.Optional(Type.String({ maxLength: 1024 })),
    metadata: Type.Optional(Type.Unknown()),
})
export type CreatePromotionRequest = Static<typeof CreatePromotionRequest>

export const UpdatePromotionRequest = Type.Partial(Type.Object({
    description: Nullable(Type.String({ maxLength: 280 })),
    status: Type.Enum(PromotionStatus),
    validFrom: Nullable(Type.String()),
    validUntil: Nullable(Type.String()),
    maxRedemptions: Nullable(Type.Number({ minimum: 1 })),
    maxRedemptionsPerContact: Nullable(Type.Number({ minimum: 1 })),
    fallbackUrl: Nullable(Type.String({ maxLength: 1024 })),
    metadata: Nullable(Type.Unknown()),
}))
export type UpdatePromotionRequest = Static<typeof UpdatePromotionRequest>

export const ListPromotionsRequest = Type.Object({
    status: Type.Optional(Type.Enum(PromotionStatus)),
    sourceType: Type.Optional(Type.Enum(PromotionSourceType)),
    audienceContactId: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
})
export type ListPromotionsRequest = Static<typeof ListPromotionsRequest>

/**
 * Shape carried on `agent_contact_event.eventData` when
 * `eventType='promotion_redeemed'`. Recorded by the platform-served
 * /c/:code redirect endpoint when a customer clicks a winback link.
 *
 * Lattice consumes these events as the conversion signal that closes
 * the pattern feedback loop: pattern detected → winback emitted →
 * promotion redeemed → next pattern fire.
 */
export const PromotionRedeemedEventData = Type.Object({
    promotionId: Type.String(),
    code: Type.String(),
    discountType: Type.Enum(PromotionDiscountType),
    discountValue: Type.Number(),
    currency: Type.String(),
    /** URL the customer was redirected to after the click. */
    redirectedTo: Type.String(),
    /** Optional FK to the engagement_execution that originally sent the
     *  winback containing this code. Lets analytics attribute redemption
     *  back to the specific dispatch. Null for codes redeemed outside
     *  the winback flow (manual cart entry, etc.). */
    engagementExecutionId: Nullable(Type.String()),
    /** Optional FK to the contact_event whose winback dispatched this code
     *  (e.g., the pattern_break event). */
    sourceEventId: Nullable(Type.String()),
})
export type PromotionRedeemedEventData = Static<typeof PromotionRedeemedEventData>
