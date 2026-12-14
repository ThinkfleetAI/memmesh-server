import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { SocialAspectRatio } from './video'

/**
 * Social Studio editor — document schema. The full state of one
 * editable video. Autosaved to the social_video row, fed straight
 * into Remotion as `inputProps` at render time.
 *
 * Design choices (see docs/social-studio/editor-design.md):
 *   - Frames everywhere (canonical render unit). UI converts to mm:ss.
 *   - Layout coords as percent of composition (0–100) so aspect ratio
 *     swaps don't reflow positioning.
 *   - Discriminated union per clip kind keeps each clip self-describing.
 *   - All IDs are ApId (ULIDs) for cross-project paste safety.
 */

// ─── Shared style fragments ────────────────────────────────────────

export const ClipLayout = Type.Object({
    /** Origin = top-left, units = percent of composition. */
    x: Type.Number({ minimum: -100, maximum: 200 }),
    y: Type.Number({ minimum: -100, maximum: 200 }),
    width: Type.Number({ minimum: 1, maximum: 200 }),
    height: Type.Number({ minimum: 1, maximum: 200 }),
    rotation: Type.Number({ minimum: -360, maximum: 360 }),
    opacity: Type.Number({ minimum: 0, maximum: 1 }),
})
export type ClipLayout = Static<typeof ClipLayout>

/** Animation preset id — see editor-design.md §3.3 for the catalog. */
export const AnimationPresetId = Type.Union([
    Type.Literal('none'),
    Type.Literal('fade'),
    Type.Literal('fade-blur'),
    Type.Literal('slide-up'),
    Type.Literal('slide-down'),
    Type.Literal('slide-left'),
    Type.Literal('slide-right'),
    Type.Literal('scale'),
    Type.Literal('scale-pop'),
    Type.Literal('scale-bounce'),
    Type.Literal('swipe-up'),
    Type.Literal('swipe-down'),
    Type.Literal('swipe-left'),
    Type.Literal('swipe-right'),
    Type.Literal('rotate-in'),
    Type.Literal('typewriter'),
    Type.Literal('word-stagger'),
])
export type AnimationPresetId = Static<typeof AnimationPresetId>

export const ClipAnimation = Type.Object({
    enter: Type.Optional(AnimationPresetId),
    exit: Type.Optional(AnimationPresetId),
})
export type ClipAnimation = Static<typeof ClipAnimation>

// ─── Per-kind sources ──────────────────────────────────────────────

export const VideoClipSource = Type.Object({
    kind: Type.Literal('video'),
    /** Either a project media id (resolved to S3 at render time) or a
     *  fully-qualified URL (Pexels stock, public CDN). */
    assetRef: Type.String(),
    trimInFrames: Type.Number({ minimum: 0 }),
    trimOutFrames: Type.Number({ minimum: 0 }),
    speed: Type.Optional(Type.Number({ minimum: 0.25, maximum: 4 })),
    volume: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    /** Mute flag — independent of volume so operators can A/B mute
     *  without losing their level. Defaults to volume === 0 if unset. */
    muted: Type.Optional(Type.Boolean()),
    /** How the source video fills the clip layout box. */
    objectFit: Type.Optional(Type.Union([
        Type.Literal('cover'),
        Type.Literal('contain'),
    ])),
    /** Brightness multiplier as a percent (100 = normal). */
    brightness: Type.Optional(Type.Number({ minimum: 0, maximum: 200 })),
    /** Border radius in pixels — applied at render time. */
    borderRadius: Type.Optional(Type.Number({ minimum: 0, maximum: 100 })),
    /** Named CSS filter preset (e.g. 'cinematic', 'vintage', 'bw'). */
    filterPreset: Type.Optional(Type.Union([
        Type.Literal('none'),
        Type.Literal('cinematic'),
        Type.Literal('vintage'),
        Type.Literal('bw'),
        Type.Literal('cool'),
        Type.Literal('warm'),
        Type.Null(),
    ])),
    /** Greenscreen / chroma-key — null/omitted = off. */
    greenscreen: Type.Optional(Nullable(Type.Object({
        sensitivity: Type.Number({ minimum: 0, maximum: 255 }),
        smoothing: Type.Number({ minimum: 0, maximum: 10 }),
        spill: Type.Number({ minimum: 0, maximum: 1 }),
    }))),
})

/** Resolve a named filter preset into a CSS `filter` value. Used by
 *  both the browser-side preview composition and the Remotion Lambda
 *  composition so they stay visually in sync. */
export function cssFilterForPreset(
    preset: 'none' | 'cinematic' | 'vintage' | 'bw' | 'cool' | 'warm' | null | undefined,
): string {
    switch (preset) {
        case 'cinematic': return 'contrast(1.15) saturate(1.1) brightness(0.95)'
        case 'vintage': return 'sepia(0.35) contrast(1.05) saturate(0.9) hue-rotate(-10deg)'
        case 'bw': return 'grayscale(1) contrast(1.1)'
        case 'cool': return 'hue-rotate(-15deg) saturate(1.1) brightness(1.02)'
        case 'warm': return 'hue-rotate(10deg) saturate(1.15) brightness(1.05)'
        default: return ''
    }
}

/** Combine brightness + filter-preset into a single CSS `filter`
 *  value. Brightness is applied as a multiplicative percent (100 =
 *  identity). Empty string when neither is set. */
export function cssFilterForVideoClipSource(source: {
    brightness?: number
    filterPreset?: 'none' | 'cinematic' | 'vintage' | 'bw' | 'cool' | 'warm' | null
}): string {
    const parts: string[] = []
    if (typeof source.brightness === 'number' && source.brightness !== 100) {
        parts.push(`brightness(${(source.brightness / 100).toFixed(2)})`)
    }
    const presetCss = cssFilterForPreset(source.filterPreset)
    if (presetCss) parts.push(presetCss)
    return parts.join(' ')
}

export const ImageClipSource = Type.Object({
    kind: Type.Literal('image'),
    assetRef: Type.String(),
    objectFit: Type.Union([
        Type.Literal('cover'),
        Type.Literal('contain'),
    ]),
})

export const TextStyles = Type.Object({
    fontFamily: Type.String(),
    fontWeight: Type.Number({ minimum: 100, maximum: 900 }),
    fontSize: Type.Number({ minimum: 1, maximum: 50 }),  // percent of composition height
    color: Type.String(),
    textAlign: Type.Union([
        Type.Literal('left'),
        Type.Literal('center'),
        Type.Literal('right'),
    ]),
    backgroundColor: Type.Optional(Nullable(Type.String())),
    padding: Type.Optional(Type.Number({ minimum: 0, maximum: 20 })),
    borderRadius: Type.Optional(Type.Number({ minimum: 0, maximum: 100 })),
    letterSpacing: Type.Optional(Type.Number({ minimum: -10, maximum: 50 })),
    lineHeight: Type.Optional(Type.Number({ minimum: 0.5, maximum: 3 })),
    textShadow: Type.Optional(Nullable(Type.String())),
    /** Optional CSS background value used as a gradient text fill.
     *  When set, the renderer applies it via
     *  `background-image: var; -webkit-background-clip: text;
     *  -webkit-text-fill-color: transparent` and the regular
     *  `color` is ignored. Example:
     *  `'linear-gradient(135deg, #6366F1, #EC4899, #F59E0B)'`. */
    gradientFill: Type.Optional(Nullable(Type.String())),
    /** Optional CSS `-webkit-text-stroke` value for outlined text.
     *  Example: `'1.5px #FFFFFF'`. */
    webkitTextStroke: Type.Optional(Nullable(Type.String())),
    /** Optional CSS box-shadow on the text container — used by
     *  glassmorphic / floating-card presets that pair a translucent
     *  background with depth. */
    boxShadow: Type.Optional(Nullable(Type.String())),
    /** Optional CSS backdrop-filter — for glassmorphic effect. */
    backdropFilter: Type.Optional(Nullable(Type.String())),
    /** Optional CSS border value for outlined / framed presets. */
    border: Type.Optional(Nullable(Type.String())),
})
export type TextStyles = Static<typeof TextStyles>

export const TextClipSource = Type.Object({
    kind: Type.Literal('text'),
    content: Type.String(),
    styles: TextStyles,
})

export const AudioClipSource = Type.Object({
    kind: Type.Literal('audio'),
    assetRef: Type.String(),
    trimInFrames: Type.Number({ minimum: 0 }),
    trimOutFrames: Type.Number({ minimum: 0 }),
    volume: Type.Number({ minimum: 0, maximum: 1 }),
    fadeInFrames: Type.Number({ minimum: 0, maximum: 90 }),
    fadeOutFrames: Type.Number({ minimum: 0, maximum: 90 }),
})

export const CaptionSegment = Type.Object({
    text: Type.String(),
    startFrame: Type.Number({ minimum: 0 }),
    endFrame: Type.Number({ minimum: 0 }),
})
export type CaptionSegment = Static<typeof CaptionSegment>

export const CaptionStyles = Type.Object({
    fontFamily: Type.String(),
    fontSize: Type.Number({ minimum: 1, maximum: 30 }),
    color: Type.String(),
    backgroundColor: Type.Optional(Nullable(Type.String())),
    /** One of our 4 caption presets — see design doc. */
    preset: Type.Union([
        Type.Literal('clean'),
        Type.Literal('boxed'),
        Type.Literal('highlighted-word'),
        Type.Literal('typewriter'),
    ]),
})
export type CaptionStyles = Static<typeof CaptionStyles>

export const CaptionClipSource = Type.Object({
    kind: Type.Literal('caption'),
    segments: Type.Array(CaptionSegment),
    styles: CaptionStyles,
})

export const StickerClipSource = Type.Object({
    kind: Type.Literal('sticker'),
    /** Catalog id — points at a curated SVG/asset shipped with the app. */
    stickerId: Type.String(),
    tint: Type.Optional(Nullable(Type.String())),
})

export const ClipSource = Type.Union([
    VideoClipSource,
    ImageClipSource,
    TextClipSource,
    AudioClipSource,
    CaptionClipSource,
    StickerClipSource,
])
export type ClipSource = Static<typeof ClipSource>

// ─── Clip + track ──────────────────────────────────────────────────

export const Clip = Type.Object({
    id: ApId,
    startFrame: Type.Number({ minimum: 0 }),
    durationFrames: Type.Number({ minimum: 1 }),
    source: ClipSource,
    /** Layout applies to visual clip kinds (video/image/text/sticker).
     *  Audio clips ignore it; caption clips use their styles instead. */
    layout: Type.Optional(ClipLayout),
    animation: Type.Optional(ClipAnimation),
})
export type Clip = Static<typeof Clip>

export const Track = Type.Object({
    id: ApId,
    /** Render z-order — 0 is bottom-most. Re-numbered on reorder. */
    index: Type.Number({ minimum: 0 }),
    label: Type.String({ maxLength: 64 }),
    muted: Type.Boolean(),
    locked: Type.Boolean(),
    clips: Type.Array(Clip),
})
export type Track = Static<typeof Track>

// ─── Brand kit snapshot ────────────────────────────────────────────

export const BrandKitSnapshot = Type.Object({
    primaryColor: Type.String(),
    secondaryColor: Type.String(),
    accentColor: Type.String(),
    fonts: Type.Object({
        heading: Type.String(),
        body: Type.String(),
    }),
    logoAssetId: Nullable(ApId),
})
export type BrandKitSnapshot = Static<typeof BrandKitSnapshot>

// ─── Document root ─────────────────────────────────────────────────

export const SocialVideoDocument = Type.Object({
    schemaVersion: Type.Literal(1),
    composition: Type.Object({
        aspectRatio: Type.Enum(SocialAspectRatio),
        fps: Type.Union([Type.Literal(30), Type.Literal(60)]),
        durationFrames: Type.Number({ minimum: 1 }),
        backgroundColor: Type.String(),
    }),
    tracks: Type.Array(Track),
    brandKit: Type.Object({
        enabled: Type.Boolean(),
        snapshot: BrandKitSnapshot,
    }),
    /** Populated when this video was started from a registered
     *  composition (review-highlight, etc.). Lets us track which
     *  template seed an operator started from for analytics + future
     *  "regenerate from new template" flows. */
    templateLineage: Type.Optional(Nullable(Type.Object({
        templateId: Type.String(),
        appliedAt: Type.String(),
    }))),
})
export type SocialVideoDocument = Static<typeof SocialVideoDocument>

// ─── Default factory + constants ───────────────────────────────────

export const ASPECT_RATIO_DIMENSIONS: Record<SocialAspectRatio, { width: number, height: number }> = {
    [SocialAspectRatio.PORTRAIT_9_16]: { width: 1080, height: 1920 },
    [SocialAspectRatio.SQUARE_1_1]: { width: 1080, height: 1080 },
    [SocialAspectRatio.LANDSCAPE_16_9]: { width: 1920, height: 1080 },
}

export const DEFAULT_BRAND_KIT_SNAPSHOT: BrandKitSnapshot = {
    primaryColor: '#0A66C2',
    secondaryColor: '#1F2937',
    accentColor: '#F97316',
    fonts: {
        heading: 'Inter',
        body: 'Inter',
    },
    logoAssetId: null,
}

/**
 * Builds an empty document for a new editor session — one default
 * track, blank composition, brand kit applied. Operators can layer
 * clips on top from the asset browser.
 */
export function buildEmptyDocument(params: {
    aspectRatio: SocialAspectRatio
    fps?: 30 | 60
    durationSeconds?: number
    brandKit?: BrandKitSnapshot
    defaultTrackId: string
}): SocialVideoDocument {
    const fps = params.fps ?? 30
    const durationSeconds = params.durationSeconds ?? 15
    return {
        schemaVersion: 1,
        composition: {
            aspectRatio: params.aspectRatio,
            fps,
            durationFrames: durationSeconds * fps,
            backgroundColor: '#000000',
        },
        tracks: [
            {
                id: params.defaultTrackId,
                index: 0,
                label: 'Track 1',
                muted: false,
                locked: false,
                clips: [],
            },
        ],
        brandKit: {
            enabled: true,
            snapshot: params.brandKit ?? DEFAULT_BRAND_KIT_SNAPSHOT,
        },
    }
}

// ─── Update request ────────────────────────────────────────────────

export const UpdateSocialVideoDocumentRequest = Type.Object({
    document: SocialVideoDocument,
})
export type UpdateSocialVideoDocumentRequest = Static<typeof UpdateSocialVideoDocumentRequest>
