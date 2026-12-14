import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Per-project review-request settings. Operators paste their public
 * review URLs (Google / external / Facebook) once during setup; the
 * review-request service uses these as defaults so the operator
 * doesn't have to specify them on every send. Display fields
 * (businessName, businessLogoUrl) brand the public capture page.
 */
export const ReviewSettings = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    /** Display name on the public capture page + in SMS/email
     *  copy ("How was your experience with {{businessName}}?"). */
    businessName: Nullable(Type.String()),
    /** Optional logo on the public capture page header. */
    businessLogoUrl: Nullable(Type.String()),
    /** Default GBP write-review URL — used when a request is created
     *  without an explicit `gbpReviewUrl`. */
    googleReviewUrl: Nullable(Type.String()),
    yelpReviewUrl: Nullable(Type.String()),
    facebookReviewUrl: Nullable(Type.String()),
    /** Override for the SMS body. Supports `{{businessName}}` and
     *  `{{link}}` placeholders. Falls back to the default in the
     *  service if null. */
    smsTemplate: Nullable(Type.String()),
    /** Override for the email subject. */
    emailSubject: Nullable(Type.String()),
    /** Override for the email body. Same placeholders as SMS. */
    emailBody: Nullable(Type.String()),
    /**
     * Minimum days between review requests to the same customer.
     * Prevents the engagement-rule trigger from spamming someone who
     * already got a request recently (think: customer makes 3
     * purchases in a week, we don't want 3 review requests). Default
     * 60 — long enough that an unhappy customer's first review is
     * locked in before the next ask, short enough that a returning
     * customer's NEXT purchase cycle gets a fresh request. Null = use
     * the system default (60).
     */
    throttleDays: Nullable(Type.Integer({ minimum: 0, maximum: 365 })),
    /**
     * How to pick the public-review platform for a 4-5★ rating.
     * - `google_only` (legacy default): always Google
     * - `round_robin`: rotate across configured URLs (Google, external,
     *   Facebook). Picks the platform with the fewest prior
     *   routings to keep distribution balanced.
     * Falls back to whatever URL exists when only one is configured.
     */
    routingStrategy: Nullable(Type.Union([
        Type.Literal('google_only'),
        Type.Literal('round_robin'),
    ])),
})
export type ReviewSettings = Static<typeof ReviewSettings>

export const UpsertReviewSettingsRequest = Type.Object({
    businessName: Type.Optional(Type.Union([Type.String({ maxLength: 256 }), Type.Null()])),
    businessLogoUrl: Type.Optional(Type.Union([Type.String({ maxLength: 2048 }), Type.Null()])),
    googleReviewUrl: Type.Optional(Type.Union([Type.String({ maxLength: 2048 }), Type.Null()])),
    yelpReviewUrl: Type.Optional(Type.Union([Type.String({ maxLength: 2048 }), Type.Null()])),
    facebookReviewUrl: Type.Optional(Type.Union([Type.String({ maxLength: 2048 }), Type.Null()])),
    smsTemplate: Type.Optional(Type.Union([Type.String({ maxLength: 2000 }), Type.Null()])),
    emailSubject: Type.Optional(Type.Union([Type.String({ maxLength: 256 }), Type.Null()])),
    emailBody: Type.Optional(Type.Union([Type.String({ maxLength: 5000 }), Type.Null()])),
    throttleDays: Type.Optional(Type.Union([Type.Integer({ minimum: 0, maximum: 365 }), Type.Null()])),
    routingStrategy: Type.Optional(Type.Union([
        Type.Literal('google_only'),
        Type.Literal('round_robin'),
        Type.Null(),
    ])),
})
export type UpsertReviewSettingsRequest = Static<typeof UpsertReviewSettingsRequest>
