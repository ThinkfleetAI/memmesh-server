import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { SocialAvatarProvider } from './avatar'

export enum SocialVideoQuality {
    /** HeyGen standard avatar video (~$1/min). */
    STANDARD = 'standard',
    /** HeyGen Avatar IV premium 1080p (~$4/min). */
    PREMIUM = 'premium',
    /** Higgsfield Soul cinematic — character-consistent talking head with motion control (~$8/min blended). */
    CINEMATIC = 'cinematic',
}

export enum SocialVideoStatus {
    /** Operator drafted the script but hasn't submitted to provider yet. */
    DRAFT = 'draft',
    /** Submitted; provider is generating. */
    GENERATING = 'generating',
    /** Provider returned source video; we're applying brand overlay. */
    COMPOSITING = 'compositing',
    /** Final branded MP4 ready. */
    READY = 'ready',
    /** Provider rejected (content policy, bad input) or composite step failed. */
    FAILED = 'failed',
    /** Operator deleted (kept for audit, not shown in UI). */
    ARCHIVED = 'archived',
}

export enum SocialAspectRatio {
    /** Reels / TikTok / Stories. */
    PORTRAIT_9_16 = 'portrait_9_16',
    /** Instagram feed / X. */
    SQUARE_1_1 = 'square_1_1',
    /** YouTube / LinkedIn / FB feed. */
    LANDSCAPE_16_9 = 'landscape_16_9',
}

export const SocialVideo = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    avatarId: Nullable(ApId),
    /** Operator's free-form scene/topic prompt (or selected template name). */
    prompt: Nullable(Type.String()),
    /** The actual spoken script (LLM-generated from prompt + brand voice, or operator-typed). */
    script: Type.String(),
    provider: Type.Enum(SocialAvatarProvider),
    quality: Type.Enum(SocialVideoQuality),
    /** Provider's job/video id for polling status. */
    providerJobId: Nullable(Type.String()),
    aspectRatio: Type.Enum(SocialAspectRatio),
    status: Type.Enum(SocialVideoStatus),
    durationSec: Nullable(Type.Number()),
    /** Raw provider output URL (no brand overlay). */
    sourceVideoUrl: Nullable(Type.String()),
    /** Final branded MP4 with logo watermark + captions. */
    brandedVideoUrl: Nullable(Type.String()),
    thumbnailUrl: Nullable(Type.String()),
    /** Auto-generated post caption + hashtags (operator can edit before posting). */
    caption: Nullable(Type.String()),
    /** What we charged the operator for this video, in credits. */
    costCredits: Nullable(Type.Number()),
    errorMessage: Nullable(Type.String()),
    createdByUserId: Nullable(ApId),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
    /** Editor document — populated when this video was opened in the
     *  Social Studio timeline editor. Null for the legacy avatar-only
     *  pipeline. The full schema lives in editor-document.ts;
     *  Type.Unknown() here keeps the SocialVideo schema cheap to
     *  validate (the editor controller validates against
     *  SocialVideoDocument explicitly on update).
     *
     *  NOTE: deliberately not wrapped in Nullable() because
     *  Nullable() emits `{ nullable: true }` and Type.Unknown()
     *  emits `{}` (no `type` field). Ajv's strict-mode JSON Schema
     *  compile rejects `nullable: true` without a `type`, so the
     *  combination crashes fast-json-stringify when Fastify
     *  pre-compiles the response serializer for `GET /videos`.
     *  Type.Unknown() already accepts null values, so the wrap was
     *  unnecessary anyway. */
    editorDocument: Type.Optional(Type.Unknown()),
})
export type SocialVideo = Static<typeof SocialVideo>

export const CreateSocialVideoRequest = Type.Object({
    avatarId: Type.Optional(ApId),
    prompt: Type.Optional(Type.String({ maxLength: 2000 })),
    script: Type.String({ minLength: 1, maxLength: 5000 }),
    quality: Type.Optional(Type.Enum(SocialVideoQuality)),
    aspectRatio: Type.Optional(Type.Enum(SocialAspectRatio)),
    provider: Type.Optional(Type.Enum(SocialAvatarProvider)),
})
export type CreateSocialVideoRequest = Static<typeof CreateSocialVideoRequest>

export const UpdateSocialVideoRequest = Type.Object({
    caption: Type.Optional(Nullable(Type.String({ maxLength: 4000 }))),
    status: Type.Optional(Type.Enum(SocialVideoStatus)),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type UpdateSocialVideoRequest = Static<typeof UpdateSocialVideoRequest>

/**
 * Caption generator — given a video prompt + brand kit, returns a
 * post-ready caption + hashtags. Sprint 1 ships the schema, real
 * LLM call wires up Sprint 4.
 */
export const GenerateCaptionRequest = Type.Object({
    prompt: Type.String({ minLength: 1, maxLength: 1000 }),
    network: Type.Optional(Type.Union([
        Type.Literal('instagram'),
        Type.Literal('tiktok'),
        Type.Literal('facebook'),
        Type.Literal('linkedin'),
        Type.Literal('x'),
    ])),
})
export type GenerateCaptionRequest = Static<typeof GenerateCaptionRequest>

export const GenerateCaptionResponse = Type.Object({
    caption: Type.String(),
    hashtags: Type.Array(Type.String()),
})
export type GenerateCaptionResponse = Static<typeof GenerateCaptionResponse>

/**
 * Render-complete callback — render-worker pod posts this once Remotion
 * Lambda has produced the final MP4. The api side then runs brand-overlay
 * compositing (existing FFmpeg pipeline) and marks READY.
 *
 * Authenticated as PrincipalType.SERVICE; the render-worker uses a
 * platform-scoped API key.
 */
export const RenderCompleteCallbackRequest = Type.Object({
    /** Public URL of the rendered MP4 in Remotion's Lambda output bucket. */
    rendererOutputUrl: Type.String(),
    /** Wall-clock seconds Lambda spent rendering. Surfaced for COGS. */
    durationSec: Type.Number(),
    /** Estimated Lambda cost in USD — null if Remotion didn't report it. */
    estimatedLambdaCostUsd: Nullable(Type.Number()),
})
export type RenderCompleteCallbackRequest = Static<typeof RenderCompleteCallbackRequest>

export const RenderFailedCallbackRequest = Type.Object({
    /** Truncated to 500 chars by the render-worker before posting. */
    error: Type.String({ maxLength: 500 }),
})
export type RenderFailedCallbackRequest = Static<typeof RenderFailedCallbackRequest>
