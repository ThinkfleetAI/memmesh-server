import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * A single review pulled from a connected review source (Google Business
 * Profile today, others later). One row per `googleReviewName` per
 * project — we re-sync on a schedule and upsert by that key so reply
 * status updates flow through naturally.
 */
export enum ReviewStarRating {
    ONE = 'ONE',
    TWO = 'TWO',
    THREE = 'THREE',
    FOUR = 'FOUR',
    FIVE = 'FIVE',
}

export const REVIEW_STAR_VALUE: Record<ReviewStarRating, number> = {
    [ReviewStarRating.ONE]: 1,
    [ReviewStarRating.TWO]: 2,
    [ReviewStarRating.THREE]: 3,
    [ReviewStarRating.FOUR]: 4,
    [ReviewStarRating.FIVE]: 5,
}

export const BusinessReview = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Google's resource name (accounts/X/locations/Y/reviews/Z) — unique per project. */
    googleReviewName: Type.String(),
    /** GBP account + location IDs for filtering and reply routing. */
    accountId: Type.String(),
    locationId: Type.String(),
    locationName: Nullable(Type.String()),
    reviewerName: Type.String(),
    reviewerProfilePhotoUri: Nullable(Type.String()),
    starRating: Type.Enum(ReviewStarRating),
    comment: Nullable(Type.String()),
    reviewCreateTime: Type.String(),
    reviewUpdateTime: Type.String(),
    replyComment: Nullable(Type.String()),
    replyUpdateTime: Nullable(Type.String()),
    /** Match to Customer when the reviewer's profile/email/phone correlates. */
    customerId: Nullable(ApId),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type BusinessReview = Static<typeof BusinessReview>

export const ReplyToReviewRequest = Type.Object({
    comment: Type.String({ minLength: 1, maxLength: 4000 }),
})
export type ReplyToReviewRequest = Static<typeof ReplyToReviewRequest>

export const ListReviewsQueryParams = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
    minStarRating: Type.Optional(Type.Number({ minimum: 1, maximum: 5 })),
    maxStarRating: Type.Optional(Type.Number({ minimum: 1, maximum: 5 })),
    repliedOnly: Type.Optional(Type.Boolean()),
    unrepliedOnly: Type.Optional(Type.Boolean()),
    locationId: Type.Optional(Type.String()),
})
export type ListReviewsQueryParams = Static<typeof ListReviewsQueryParams>

export const ReviewSummary = Type.Object({
    totalReviews: Type.Number(),
    averageStarRating: Type.Number(),
    distribution: Type.Object({
        ONE: Type.Number(),
        TWO: Type.Number(),
        THREE: Type.Number(),
        FOUR: Type.Number(),
        FIVE: Type.Number(),
    }),
    unrepliedCount: Type.Number(),
})
export type ReviewSummary = Static<typeof ReviewSummary>
