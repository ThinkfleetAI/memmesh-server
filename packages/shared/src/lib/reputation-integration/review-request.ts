import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum ReviewRequestChannel {
    SMS = 'sms',
    EMAIL = 'email',
}

export enum ReviewRequestStatus {
    PENDING = 'pending',
    SENT = 'sent',
    VIEWED = 'viewed',
    RESPONDED = 'responded',
    FAILED = 'failed',
}

/**
 * Where a 4-5★ rating drove the customer to leave the public review.
 * Captured on the review_request row at send time (based on the
 * routing strategy) so the analytics view can show distribution.
 *
 * `google` is the historical default — before routing was a thing,
 * every request used the Google review URL.
 */
export enum ReviewRequestRoutedPlatform {
    GOOGLE = 'google',
    YELP = 'yelp',
    FACEBOOK = 'facebook',
}

export const ReviewRequest = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    customerId: Nullable(ApId),
    /** Unguessable public identifier — appears in the SMS link. */
    token: Type.String(),
    channel: Type.Enum(ReviewRequestChannel),
    phone: Nullable(Type.String()),
    email: Nullable(Type.String()),
    businessName: Nullable(Type.String()),
    /** GBP "write review" URL the customer is redirected to on a 4-5★ rating. */
    gbpReviewUrl: Nullable(Type.String()),
    status: Type.Enum(ReviewRequestStatus),
    sentAt: Nullable(Type.String()),
    viewedAt: Nullable(Type.String()),
    respondedAt: Nullable(Type.String()),
    /** 1-5 star rating from the customer. */
    starRating: Nullable(Type.Number()),
    /** Free-text feedback (only captured on 1-3★). */
    feedback: Nullable(Type.String()),
    redirectedToGbp: Type.Boolean(),
    /** Which public-review platform the magic link will redirect to
     *  on a 4-5★ rating. Set at send time by the routing strategy in
     *  ReviewSettings. Null on legacy rows from before routing
     *  shipped — those default to Google for back-compat. */
    routedPlatform: Nullable(Type.Enum(ReviewRequestRoutedPlatform)),
    errorMessage: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type ReviewRequest = Static<typeof ReviewRequest>

export const CreateReviewRequest = Type.Object({
    customerId: Type.Optional(ApId),
    phone: Type.Optional(Type.String()),
    email: Type.Optional(Type.String()),
    /** Override the default message. {{businessName}} interpolates. */
    customMessage: Type.Optional(Type.String({ maxLength: 1000 })),
    /** Override the default GBP review URL (when the project has multiple
     *  locations and the operator wants to target a specific one). */
    gbpReviewUrl: Type.Optional(Type.String()),
})
export type CreateReviewRequest = Static<typeof CreateReviewRequest>

export const ReviewRequestRespondBody = Type.Object({
    starRating: Type.Number({ minimum: 1, maximum: 5 }),
    feedback: Type.Optional(Type.String({ maxLength: 4000 })),
})
export type ReviewRequestRespondBody = Static<typeof ReviewRequestRespondBody>

export const ReviewRequestRespondResponse = Type.Object({
    /** When 4-5★, the GBP write-review URL the client should redirect to. */
    redirectUrl: Nullable(Type.String()),
    /** When 1-3★, server-rendered "thanks for the feedback" message. */
    thanksMessage: Nullable(Type.String()),
})
export type ReviewRequestRespondResponse = Static<typeof ReviewRequestRespondResponse>
