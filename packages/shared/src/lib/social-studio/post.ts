import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum SocialPostNetwork {
    INSTAGRAM = 'instagram',
    TIKTOK = 'tiktok',
    FACEBOOK = 'facebook',
    LINKEDIN = 'linkedin',
    X = 'x',
    YOUTUBE = 'youtube',
}

export enum SocialPostStatus {
    /** Operator scheduled but not yet sent. */
    SCHEDULED = 'scheduled',
    /** Sent — either manually or via direct API. */
    POSTED = 'posted',
    /** Failed to send via direct API; operator can retry or post manually. */
    FAILED = 'failed',
}

export const SocialPost = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    videoId: ApId,
    network: Type.Enum(SocialPostNetwork),
    caption: Nullable(Type.String()),
    scheduledAt: Nullable(Type.String()),
    postedAt: Nullable(Type.String()),
    status: Type.Enum(SocialPostStatus),
    /** External post id from the network (Instagram media id, TikTok video id). */
    externalPostId: Nullable(Type.String()),
    /** Public URL of the live post. */
    externalPostUrl: Nullable(Type.String()),
    errorMessage: Nullable(Type.String()),
    createdByUserId: Nullable(ApId),
})
export type SocialPost = Static<typeof SocialPost>

export const CreateSocialPostRequest = Type.Object({
    videoId: ApId,
    network: Type.Enum(SocialPostNetwork),
    caption: Type.Optional(Type.String({ maxLength: 4000 })),
    scheduledAt: Type.Optional(Type.String()),
    /** When true, only marks as scheduled; operator records the actual post via PATCH later. */
    scheduleOnly: Type.Optional(Type.Boolean()),
})
export type CreateSocialPostRequest = Static<typeof CreateSocialPostRequest>

export const MarkSocialPostPostedRequest = Type.Object({
    externalPostUrl: Type.Optional(Type.String()),
    externalPostId: Type.Optional(Type.String()),
})
export type MarkSocialPostPostedRequest = Static<typeof MarkSocialPostPostedRequest>
