import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

export enum SocialThumbnailStatus {
    PENDING = 'PENDING',
    GENERATING = 'GENERATING',
    READY = 'READY',
    FAILED = 'FAILED',
}

export enum SocialThumbnailSize {
    SQUARE = '1024x1024',
    LANDSCAPE = '1792x1024',
    PORTRAIT = '1024x1792',
}

/**
 * Default model identifier as resolved against LiteLLM. Operators can
 * override per-request — model is stored on the row for audit.
 *
 * `flux-1-schnell` is registered in our LiteLLM proxy via fal.ai —
 * ~$0.003 per image, typically 3-5 second renders. Operators who want
 * something else (DALL-E 3, custom Flux Pro endpoint, etc.) can
 * register additional models in LiteLLM and pass them via the
 * `model` field on the generate request.
 */
export const DEFAULT_THUMBNAIL_MODEL = 'flux-1-schnell'

export const SocialThumbnail = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    prompt: Type.String({ minLength: 1, maxLength: 4000 }),
    model: Type.String({ minLength: 1, maxLength: 120 }),
    size: Type.Enum(SocialThumbnailSize),
    status: Type.Enum(SocialThumbnailStatus),
    /** File-service id when status=READY. */
    fileId: Nullable(ApId),
    /** Public / signed URL — may rotate; persisted as a cached value. */
    imageUrl: Nullable(Type.String({ maxLength: 2048 })),
    /** Set when status=FAILED — operator-facing error message. */
    error: Nullable(Type.String({ maxLength: 2000 })),
    /** Wall-clock time of the generation request. */
    generationTimeMs: Nullable(Type.Integer({ minimum: 0 })),
    createdByUserId: Nullable(ApId),
})
export type SocialThumbnail = Static<typeof SocialThumbnail>

export const CreateSocialThumbnailRequest = Type.Object({
    prompt: Type.String({ minLength: 1, maxLength: 4000 }),
    model: Type.Optional(Type.String({ minLength: 1, maxLength: 120 })),
    size: Type.Optional(Type.Enum(SocialThumbnailSize)),
})
export type CreateSocialThumbnailRequest = Static<typeof CreateSocialThumbnailRequest>

export const ListSocialThumbnailsRequest = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
    status: Type.Optional(Type.Enum(SocialThumbnailStatus)),
})
export type ListSocialThumbnailsRequest = Static<typeof ListSocialThumbnailsRequest>
