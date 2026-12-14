import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'
import { AssetMediaType, AssetProvider } from './stock-asset'

/**
 * Asset usage / license audit trail.
 *
 * Records every time a stock asset is *used* (dropped into a landing-
 * page block, an email template, a thumbnail, etc.). Phase 2 paid
 * providers (Envato Elements, Adobe Stock, Motion Array, Shutterstock,
 * Storyblocks) tie licensing to per-use accounting — the operator's
 * subscription terms cap how many assets they can use per month, and
 * compliance audits ask "show me every asset you used in March."
 *
 * Free providers (Pexels / Unsplash / Pixabay) don't require this
 * tracking but we record it uniformly so the audit surface is the
 * same regardless of which providers the operator subscribed to.
 */

export enum AssetUsageSurface {
    LANDING_PAGE = 'landing_page',
    MESSAGE_TEMPLATE = 'message_template',
    THUMBNAIL_STUDIO = 'thumbnail_studio',
    SOCIAL_STUDIO = 'social_studio',
    /** Generic / standalone use — operator copied the URL from the
     *  Creative Assets browse page but we don't know where it ended
     *  up. Recorded so usage counts at least include it. */
    OTHER = 'other',
}

export const AssetUsage = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    provider: Type.Enum(AssetProvider),
    /** Provider-specific id of the asset (e.g. Pexels photo id). */
    providerId: Type.String({ minLength: 1, maxLength: 255 }),
    mediaType: Type.Enum(AssetMediaType),
    /** The URL the operator inserted. May be the full-size or thumbnail
     *  URL depending on the picker callback. */
    assetUrl: Type.String({ maxLength: 2048 }),
    /** Asset title / alt text at the moment of selection — captured so
     *  audit reports don't have to re-query the provider. */
    title: Nullable(Type.String({ maxLength: 500 })),
    /** Asset creator name at the moment of selection. */
    creator: Nullable(Type.String({ maxLength: 255 })),
    /** Provider-stated license string at moment of selection ('free',
     *  'free_with_credit', 'subscription_required', etc.). */
    license: Nullable(Type.String({ maxLength: 64 })),
    /** Which surface used the asset. */
    surface: Type.Enum(AssetUsageSurface),
    /** Optional id of the entity (landing page, message template,
     *  thumbnail) the asset was inserted into. Operator audit reports
     *  group by this to show 'this email used these 5 stock photos'. */
    surfaceEntityId: Nullable(Type.String({ maxLength: 255 })),
    /** User who performed the action. */
    usedByUserId: Nullable(ApId),
})
export type AssetUsage = Static<typeof AssetUsage>

export const RecordAssetUsageRequest = Type.Object({
    provider: Type.Enum(AssetProvider),
    providerId: Type.String({ minLength: 1, maxLength: 255 }),
    mediaType: Type.Enum(AssetMediaType),
    assetUrl: Type.String({ maxLength: 2048 }),
    title: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    creator: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
    license: Type.Optional(Nullable(Type.String({ maxLength: 64 }))),
    surface: Type.Enum(AssetUsageSurface),
    surfaceEntityId: Type.Optional(Nullable(Type.String({ maxLength: 255 }))),
})
export type RecordAssetUsageRequest = Static<typeof RecordAssetUsageRequest>

export const ListAssetUsageRequest = Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200 })),
    provider: Type.Optional(Type.Enum(AssetProvider)),
    surface: Type.Optional(Type.Enum(AssetUsageSurface)),
    /** Filter by surface entity id (e.g. "show me every asset used in
     *  this landing page"). */
    surfaceEntityId: Type.Optional(Type.String()),
})
export type ListAssetUsageRequest = Static<typeof ListAssetUsageRequest>
