import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Creative assets — stock asset search across external providers.
 *
 * Phase 1 of the Creative Assets MOAT initiative. Lets clients search
 * Pexels + Unsplash (free APIs) directly inside our content surfaces
 * (landing pages, thumbnails, message templates) without download +
 * upload. Phase 2 adds Envato / Adobe / Motion Array (paid OAuth).
 *
 * No persistence in v1 — search results are returned live from each
 * provider and not cached. When an asset is actually USED somewhere
 * (e.g., dropped into a landing-page image block), the consuming
 * surface decides whether to import it into the existing
 * clawdbot_media_asset library or just reference the provider URL.
 */

export enum AssetProvider {
    // Free tier — Phase 1
    PEXELS = 'pexels',
    UNSPLASH = 'unsplash',
    PIXABAY = 'pixabay',
    // Phase 2 — paid providers (credential collection live; search
    // adapters land per-provider once we have a working dev key).
    ENVATO_ELEMENTS = 'envato_elements',
    ADOBE_STOCK = 'adobe_stock',
    MOTION_ARRAY = 'motion_array',
    // Phase 3 — additional paid providers.
    SHUTTERSTOCK = 'shutterstock',
    STORYBLOCKS = 'storyblocks',
    // CREATIVE_MARKET deferred — limited API access (marketplace model
    // rather than subscription); revisit only if a client explicitly
    // asks for it.
}

export enum AssetMediaType {
    IMAGE = 'image',
    VIDEO = 'video',
    AUDIO = 'audio',
    /** Phase 3 — graphic templates, fonts, etc. */
    GRAPHIC = 'graphic',
}

export const StockAsset = Type.Object({
    /** Unique within the provider's namespace. Combine with provider to
     *  get a globally unique key — `${provider}:${id}`. */
    providerId: Type.String(),
    provider: Type.Enum(AssetProvider),
    mediaType: Type.Enum(AssetMediaType),
    title: Type.String(),
    /** URL of the asset itself (image src, video src, audio src). */
    url: Type.String(),
    /** Smaller URL suitable for grid previews. Falls back to url. */
    thumbnailUrl: Type.String(),
    /** Original dimensions when known. */
    width: Type.Optional(Type.Number()),
    height: Type.Optional(Type.Number()),
    /** Duration in seconds for video/audio. */
    durationSeconds: Type.Optional(Type.Number()),
    /** Provider-attributed creator (link back required by some
     *  providers' license terms). */
    creator: Type.Optional(Type.String()),
    creatorUrl: Type.Optional(Type.String()),
    /** Where this asset's source page lives — required by license terms
     *  for credit + opens in a new tab from the picker UI. */
    sourcePageUrl: Type.Optional(Type.String()),
    /** License flavor. 'free' = no attribution required, 'free_with_credit' =
     *  provider requires credit, 'paid_subscription' = requires the
     *  operator's paid subscription to download/use. */
    license: Type.Union([
        Type.Literal('free'),
        Type.Literal('free_with_credit'),
        Type.Literal('paid_subscription'),
    ]),
    /** Optional categorical tags from the provider. */
    tags: Type.Optional(Type.Array(Type.String())),
})
export type StockAsset = Static<typeof StockAsset>

export const StockAssetSearchRequest = Type.Object({
    query: Type.String({ minLength: 1, maxLength: 200 }),
    /** Filter to specific media types. Empty = all types. */
    mediaType: Type.Optional(Type.Enum(AssetMediaType)),
    /** Cap providers for this search. Empty = all enabled providers. */
    providers: Type.Optional(Type.Array(Type.Enum(AssetProvider))),
    /** 1-based page number; provider adapters translate to per-API
     *  cursoring as needed. */
    page: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
    /** Per-provider page size cap. Service trims to this when fanning
     *  out across providers. */
    perProviderLimit: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
    /** When true, only return providers that have credentials configured
     *  on the platform / project. False (default) = include free providers
     *  that work with no auth at all. */
    onlyConfigured: Type.Optional(Type.Boolean()),
})
export type StockAssetSearchRequest = Static<typeof StockAssetSearchRequest>

/**
 * Per-project account / subscription a project owner has wired up for a
 * stock-asset provider. Lets clients connect their own paid Envato / Adobe
 * Stock / Shutterstock subscriptions and have the platform's search use
 * them — same MOAT framing in `project_creative_asset_integrations`.
 *
 * Credentials are stored as an encrypted blob (`credentialsCipher`) because
 * provider auth shapes differ: Pexels just needs an API key, Unsplash needs
 * an access key, Envato needs an OAuth bearer token, etc. The adapter knows
 * how to interpret its provider's shape.
 *
 * Per-project credentials take precedence over the platform-level system
 * props (AppSystemProp.PEXELS_API_KEY / UNSPLASH_ACCESS_KEY). When no
 * project credentials exist, the platform-level keys still apply.
 */
export const AssetProviderAccount = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    provider: Type.Enum(AssetProvider),
    /** Operator-visible label so they can tell "Personal Pexels" apart
     *  from "Client X Pexels" when reading the list. */
    label: Type.String(),
    /** Whether the platform should actually use this account for searches.
     *  Lets operators temporarily disable an account without deleting it. */
    enabled: Type.Boolean(),
    /** Set on most recent successful use — surfaces "last verified" in the
     *  UI so operators can tell which credentials are still working. */
    lastVerifiedAt: Nullable(Type.String()),
    /** User who created the account (audit trail). */
    createdById: Nullable(Type.String()),
})
export type AssetProviderAccount = Static<typeof AssetProviderAccount>

export const CreateAssetProviderAccountRequest = Type.Object({
    provider: Type.Enum(AssetProvider),
    label: Type.String({ minLength: 1, maxLength: 80 }),
    /** Provider-specific credentials. Shape varies by provider:
     *   - Pexels:   { apiKey: string }
     *   - Unsplash: { accessKey: string }
     *   - Envato/Adobe/Shutterstock: { apiKey: string } (Phase 2 — adapters TBD)
     *
     *  Server validates shape per provider before encrypting. Never echoes
     *  the raw values back on read paths.
     */
    credentials: Type.Record(Type.String(), Type.String()),
})
export type CreateAssetProviderAccountRequest = Static<typeof CreateAssetProviderAccountRequest>

export const UpdateAssetProviderAccountRequest = Type.Partial(Type.Object({
    label: Type.String({ minLength: 1, maxLength: 80 }),
    enabled: Type.Boolean(),
    /** Optional — only present when the operator is rotating credentials. */
    credentials: Type.Record(Type.String(), Type.String()),
}))
export type UpdateAssetProviderAccountRequest = Static<typeof UpdateAssetProviderAccountRequest>

export const StockAssetSearchResponse = Type.Object({
    query: Type.String(),
    results: Type.Array(StockAsset),
    /** Per-provider summary so the UI can show "3 from Pexels, 2 from
     *  Unsplash" or surface which provider failed. */
    providerStatus: Type.Array(Type.Object({
        provider: Type.Enum(AssetProvider),
        ok: Type.Boolean(),
        count: Type.Number(),
        error: Type.Optional(Type.String()),
        /** True when the provider is configured (has API keys); false
         *  when we silently skipped it because no credentials are wired up. */
        configured: Type.Boolean(),
    })),
    /** Total accumulated across all providers. */
    totalResults: Type.Number(),
    /** Wall-clock duration of the cross-provider fan-out. */
    durationMs: Type.Number(),
})
export type StockAssetSearchResponse = Static<typeof StockAssetSearchResponse>
