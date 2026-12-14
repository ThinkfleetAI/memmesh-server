import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common/base-model'

/**
 * Single source of truth for what the platform charges customers for.
 *
 * Every billable action — Twilio passthroughs, our own services, future
 * add-ons — has a row here. Pricing is stored as cents (integer) to avoid
 * float rounding. UI surfaces `retailCostCents` in cost-confirmation
 * modals so operators see the price before they trigger a charge.
 */

export enum ChargeableActionUnit {
    /** One-time fee (e.g. A2P brand registration $46). */
    ONE_TIME = 'one_time',
    /** Recurring monthly fee (e.g. campaign $10/mo, phone number $3/mo). */
    MONTHLY = 'monthly',
    /** Per-event meter (e.g. SMS send, voice minute, identity check). */
    PER_EVENT = 'per_event',
}

export enum ChargeableActionCategory {
    TELEPHONY = 'telephony',
    SMS_COMPLIANCE = 'sms_compliance',
    VOICE = 'voice',
    AI_INFERENCE = 'ai_inference',
    LEAD_GEN = 'lead_gen',
    EMAIL = 'email',
    IDENTITY = 'identity',
    PLATFORM = 'platform',
    SOCIAL_STUDIO = 'social_studio',
}

export const ChargeableAction = Type.Object({
    slug: Type.String(),
    displayName: Type.String(),
    description: Nullable(Type.String()),
    category: Type.Enum(ChargeableActionCategory),
    unit: Type.Enum(ChargeableActionUnit),
    /** What we pay the underlying vendor (Twilio, OpenAI, Stripe, etc). */
    vendorCostCents: Type.Number({ minimum: 0 }),
    /** What we charge the customer. retailCostCents - vendorCostCents = our margin. */
    retailCostCents: Type.Number({ minimum: 0 }),
    /** Stripe Price ID (subscription_item-driven prices). Optional — some
     *  chargeables are billed via inline invoice items, not subscription. */
    stripePriceId: Nullable(Type.String()),
    /** Stripe Meter event_name (usage-based metering). Hooks
     *  stripeMeteringService.recordMeterEvent. */
    stripeMeterEventName: Nullable(Type.String()),
    enabled: Type.Boolean(),
    /** Free-form metadata (vendor names, feature flags). Nullable so rows
     *  inserted before the `DEFAULT '{}'` clause existed (or hand-edited
     *  to NULL in some envs) don't fail Fastify response validation. */
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    created: Type.String(),
    updated: Type.String(),
})
export type ChargeableAction = Static<typeof ChargeableAction>

export const UpsertChargeableActionRequest = Type.Object({
    slug: Type.String({ minLength: 1, maxLength: 100 }),
    displayName: Type.String({ minLength: 1, maxLength: 255 }),
    description: Type.Optional(Type.String()),
    category: Type.Enum(ChargeableActionCategory),
    unit: Type.Enum(ChargeableActionUnit),
    vendorCostCents: Type.Number({ minimum: 0 }),
    retailCostCents: Type.Number({ minimum: 0 }),
    stripePriceId: Type.Optional(Type.String()),
    stripeMeterEventName: Type.Optional(Type.String()),
    enabled: Type.Optional(Type.Boolean()),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type UpsertChargeableActionRequest = Static<typeof UpsertChargeableActionRequest>

/**
 * Stable slugs we reference from server code. Adding a new slug here
 * means the seed function will insert/update the row on next boot, and
 * call sites can reference the constant instead of stringly-typing.
 */
export const ChargeableActionSlug = {
    // SMS / A2P 10DLC (Twilio passthroughs)
    A2P_BRAND_REGISTRATION: 'a2p_brand_registration',
    A2P_CAMPAIGN_VETTING: 'a2p_campaign_vetting',
    A2P_CAMPAIGN_MONTHLY: 'a2p_campaign_monthly',

    // Telephony
    PHONE_NUMBER_MONTHLY: 'phone_number_monthly',
    SMS_SEND: 'sms_send',
    VERIFIED_NUMBER_MONTHLY: 'verified_number_monthly',
    BRANDED_CALL: 'branded_call',

    // Voice
    VOICE_MINUTE: 'voice_minute',

    // AI
    AI_CREDIT: 'ai_credit',

    // Identity
    IDENTITY_VERIFICATION: 'identity_verification',

    // Lead gen
    LEAD_BROWSER_MINUTE: 'lead_browser_minute',
    LEAD_EMAIL_LOOKUP: 'lead_email_lookup',

    // Email
    EMAIL_SEND: 'email_send',

    // Social Studio (avatar + video gen)
    SOCIAL_AVATAR_TRAINING: 'social_avatar_training',
    SOCIAL_VOICE_CLONE: 'social_voice_clone',
    SOCIAL_VIDEO_SECOND_STANDARD: 'social_video_second_standard',
    SOCIAL_VIDEO_SECOND_PREMIUM: 'social_video_second_premium',
    SOCIAL_VIDEO_SECOND_CINEMATIC: 'social_video_second_cinematic',
    /** One selfie → multi-view character reference sheet via Nanobanana 2
     *  through Higgsfield. Pairs with the avatar pipeline as a faster-than-
     *  training onboarding path: operator uploads/captures one image and
     *  gets a polished 7-pose reference sheet usable for Soul ID + scene
     *  generation. Vendor cost is per-image (Higgsfield brokered), retail
     *  is one-time per generation (operator can re-run for variants). */
    SOCIAL_CHARACTER_SHEET: 'social_character_sheet',
} as const
export type ChargeableActionSlug = typeof ChargeableActionSlug[keyof typeof ChargeableActionSlug]
