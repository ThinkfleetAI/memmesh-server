import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable, NullableEnum } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Brand kit — per-project visual identity used by Social Studio when
 * compositing branded overlays onto generated videos (logo watermark,
 * caption color, outro card) and by the LLM caption-generator
 * (brandVoiceParagraph feeds the prompt).
 *
 * One brand kit per project. Stock branding fallback if not set.
 */

export enum WatermarkPosition {
    TOP_LEFT = 'top_left',
    TOP_RIGHT = 'top_right',
    BOTTOM_LEFT = 'bottom_left',
    BOTTOM_RIGHT = 'bottom_right',
    NONE = 'none',
}

export enum CaptionTone {
    PROFESSIONAL = 'professional',
    PLAYFUL = 'playful',
    URGENT = 'urgent',
    TRUSTWORTHY = 'trustworthy',
    LUXURY = 'luxury',
}

export const SocialBrandKit = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    logoUrl: Nullable(Type.String()),
    primaryColor: Nullable(Type.String()),
    secondaryColor: Nullable(Type.String()),
    /** Curated list — one of: 'inter', 'poppins', 'montserrat', 'playfair', 'oswald'. */
    fontFamily: Nullable(Type.String()),
    watermarkPosition: Type.Enum(WatermarkPosition),
    /** Free-text paragraph: "We're a family-owned plumbing shop in Austin,
     *  casual tone, lead with reliability and same-day service." Fed into
     *  the script LLM and caption LLM as system context. */
    brandVoiceParagraph: Nullable(Type.String()),
    defaultCaptionTone: NullableEnum(Type.Enum(CaptionTone)),
})
export type SocialBrandKit = Static<typeof SocialBrandKit>

export const UpsertSocialBrandKitRequest = Type.Object({
    logoUrl: Type.Optional(Nullable(Type.String())),
    primaryColor: Type.Optional(Nullable(Type.String({ pattern: '^#[0-9a-fA-F]{6}$' }))),
    secondaryColor: Type.Optional(Nullable(Type.String({ pattern: '^#[0-9a-fA-F]{6}$' }))),
    fontFamily: Type.Optional(Nullable(Type.String())),
    watermarkPosition: Type.Optional(Type.Enum(WatermarkPosition)),
    brandVoiceParagraph: Type.Optional(Nullable(Type.String({ maxLength: 2000 }))),
    defaultCaptionTone: Type.Optional(NullableEnum(Type.Enum(CaptionTone))),
})
export type UpsertSocialBrandKitRequest = Static<typeof UpsertSocialBrandKitRequest>
