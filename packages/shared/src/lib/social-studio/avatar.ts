import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Social Studio — AI Avatar Studio for SMB owners.
 *
 * An "avatar" is a trained likeness (video + voice clone) of a real
 * person. The operator records ~5 minutes of guided footage once,
 * then generates unlimited videos of "themselves" speaking any
 * scripted message. Powers Reels / TikTok / Stories without ever
 * filming again.
 *
 * Provider-agnostic by design — HeyGen for v1, room for Higgsfield
 * Soul / Hedra / self-hosted (MuseTalk + LivePortrait) later. The
 * provider abstraction holds the API key + handles training +
 * generation; we just track ids and statuses.
 */

export enum SocialAvatarProvider {
    HEYGEN = 'heygen',
    HIGGSFIELD = 'higgsfield',
    HEDRA = 'hedra',
    SELF_HOSTED = 'self_hosted',
    ELEVENLABS = 'elevenlabs',
    STUB = 'stub',
}

export enum SocialAvatarStatus {
    /** Created but training not yet kicked off (operator still uploading footage). */
    DRAFT = 'draft',
    /** Submitted to provider; provider is training the avatar. */
    TRAINING = 'training',
    /** Ready to use for video generation. */
    READY = 'ready',
    /** Provider failed to train (uploaded footage too short, face not detected, etc.). */
    FAILED = 'failed',
    /** Operator deactivated; provider slot reclaimed. */
    ARCHIVED = 'archived',
}

export enum SocialAvatarKind {
    /** Trained on operator's own face/voice (default). */
    PERSONAL = 'personal',
    /** Trained on a team member's face/voice via consent capture. */
    TEAM = 'team',
    /** Generic stock avatar provided by the platform (no training required). */
    STOCK = 'stock',
}

export const SocialAvatar = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Operator-friendly name shown in pickers ("Tom" or "Sarah, Front-of-house"). */
    name: Type.String(),
    kind: Type.Enum(SocialAvatarKind),
    provider: Type.Enum(SocialAvatarProvider),
    /** Provider's avatar id (e.g. HeyGen avatar uuid). Null until training kicks off. */
    providerAvatarId: Nullable(Type.String()),
    /** Foreign key to social_voice_clone.id. */
    voiceCloneId: Nullable(ApId),
    status: Type.Enum(SocialAvatarStatus),
    /** Stripe Identity verification id — required before training to confirm the
     *  person in the footage is the operator (or a consented team member). */
    identityVerificationId: Nullable(Type.String()),
    consentVerifiedAt: Nullable(Type.String()),
    /** S3 key for the source training video (kept for re-train + audit). */
    trainingVideoFileId: Nullable(ApId),
    /** Public preview URL (provider's hosted preview) once training completes. */
    previewVideoUrl: Nullable(Type.String()),
    /** Provider error message if status=FAILED. */
    errorMessage: Nullable(Type.String()),
    /** Operator who created this avatar (audit trail). */
    createdByUserId: Nullable(ApId),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type SocialAvatar = Static<typeof SocialAvatar>

export const CreateSocialAvatarRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 255 }),
    kind: Type.Optional(Type.Enum(SocialAvatarKind)),
    provider: Type.Optional(Type.Enum(SocialAvatarProvider)),
    trainingVideoFileId: Type.Optional(ApId),
    voiceSampleFileId: Type.Optional(ApId),
})
export type CreateSocialAvatarRequest = Static<typeof CreateSocialAvatarRequest>

export const UpdateSocialAvatarRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    status: Type.Optional(Type.Enum(SocialAvatarStatus)),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type UpdateSocialAvatarRequest = Static<typeof UpdateSocialAvatarRequest>

/**
 * Voice clone — separately tracked because a single voice can be
 * reused across multiple avatars (e.g. operator voice on operator's
 * own avatar AND on a stock avatar that "sounds like" them).
 */
export const SocialVoiceClone = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String(),
    provider: Type.Enum(SocialAvatarProvider),
    /** Provider's voice id (e.g. ElevenLabs voice_id). */
    providerVoiceId: Nullable(Type.String()),
    sampleAudioFileId: Nullable(ApId),
    status: Type.Enum(SocialAvatarStatus),
    errorMessage: Nullable(Type.String()),
})
export type SocialVoiceClone = Static<typeof SocialVoiceClone>
