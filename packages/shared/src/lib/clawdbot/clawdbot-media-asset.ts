import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Media asset types for the RCS/MMS media library foundation.
 * Discriminates handling (thumbnails, transcoding rules, MMS size caps,
 * RCS card rendering, alt-text generation scope, etc.).
 */
export enum MediaAssetType {
    IMAGE = 'image',
    VIDEO = 'video',
    AUDIO = 'audio',
    DOCUMENT = 'document',
}

/**
 * Canonical media asset row. Stored in `clawdbot_media_asset`.
 *
 * - `storageKey` is the immutable S3 object key.
 * - `url` is a cached pre-signed URL (only meaningful for a few days).
 *   Service regenerates when <1h TTL remains.
 * - `altText` + `tags` are populated by the Claude Vision pass for
 *   images (fire-and-forget on upload).
 */
export const ClawdbotMediaAsset = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    type: Type.Enum(MediaAssetType),
    mimeType: Type.String(),
    filename: Type.String(),
    storageKey: Type.String(),
    url: Nullable(Type.String()),
    width: Nullable(Type.Number()),
    height: Nullable(Type.Number()),
    durationMs: Nullable(Type.Number()),
    sizeBytes: Type.Number(),
    altText: Nullable(Type.String()),
    tags: Type.Array(Type.String()),
    uploadedByUserId: Nullable(Type.String()),
})
export type ClawdbotMediaAsset = Static<typeof ClawdbotMediaAsset>

export const UpdateMediaAssetRequest = Type.Object({
    altText: Type.Optional(Type.String()),
    tags: Type.Optional(Type.Array(Type.String())),
})
export type UpdateMediaAssetRequest = Static<typeof UpdateMediaAssetRequest>

export const ListMediaAssetsRequest = Type.Object({
    type: Type.Optional(Type.Enum(MediaAssetType)),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
    cursor: Type.Optional(Type.String()),
})
export type ListMediaAssetsRequest = Static<typeof ListMediaAssetsRequest>

export const ListMediaAssetsResponse = Type.Object({
    data: Type.Array(ClawdbotMediaAsset),
    next: Nullable(Type.String()),
})
export type ListMediaAssetsResponse = Static<typeof ListMediaAssetsResponse>

/** Allowed MIME prefixes/types for uploads. Enforced at controller layer. */
export const MEDIA_ALLOWED_MIME_PREFIXES = ['image/'] as const
export const MEDIA_ALLOWED_MIME_TYPES = [
    'video/mp4',
    'video/webm',
    'audio/mpeg',
    'audio/ogg',
    'application/pdf',
] as const

/** 100 MB hard cap for MMS/RCS media. */
export const MEDIA_MAX_UPLOAD_BYTES = 100 * 1024 * 1024

export function inferMediaAssetType(mimeType: string): MediaAssetType {
    if (mimeType.startsWith('image/')) return MediaAssetType.IMAGE
    if (mimeType.startsWith('video/')) return MediaAssetType.VIDEO
    if (mimeType.startsWith('audio/')) return MediaAssetType.AUDIO
    return MediaAssetType.DOCUMENT
}
