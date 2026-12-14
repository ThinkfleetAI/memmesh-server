import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Social Studio template catalog.
 *
 * Each template is a Remotion composition (or pre-purchased template
 * adapted to our shape) that takes structured props — operator's
 * avatar, brand colors, headline, subtitle, CTA, etc. — and renders
 * a branded video for posting to social platforms.
 *
 * Templates are platform-curated (operator can't author one from
 * scratch in v1). We ship a starter library of 10 polished options
 * covering common SMB scenarios.
 */

export enum SocialStudioTemplateCategory {
    SALES_LAUNCH = 'sales_launch',
    TESTIMONIAL = 'testimonial',
    BEFORE_AFTER = 'before_after',
    PRODUCT_SHOWCASE = 'product_showcase',
    LIMITED_TIME_OFFER = 'limited_time_offer',
    WEEKLY_RECAP = 'weekly_recap',
    EMPLOYEE_SPOTLIGHT = 'employee_spotlight',
    LOCATION_ANNOUNCEMENT = 'location_announcement',
    MENU_REVEAL = 'menu_reveal',
    REVIEW_HIGHLIGHT = 'review_highlight',
    /** Generic catch-all for templates added by operators / partners
     *  that don't map to the curated categories. */
    OTHER = 'other',
}

export enum SocialStudioTemplateAspectRatio {
    VERTICAL = '9:16',
    SQUARE = '1:1',
    HORIZONTAL = '16:9',
}

export enum SocialStudioTemplateTier {
    /** Built-in, every operator gets it. */
    STARTER = 'starter',
    /** Paid plan tier required (Growth or above). */
    GROWTH = 'growth',
    /** Highest tier — premium / partner-licensed templates. */
    SCALE = 'scale',
}

export enum SocialStudioTemplateStatus {
    /** Template is published + renderable. */
    ACTIVE = 'active',
    /** Hidden from gallery — composition not yet authored or being
     *  reworked. Used during the staged rollout where metadata lands
     *  before the Remotion composition is ready. */
    DRAFT = 'draft',
    /** Removed from the catalog but kept for historical render lookups. */
    ARCHIVED = 'archived',
}

/**
 * Prop spec — what the operator (or AI copy-fill) must provide for the
 * template to render. Drives the template-detail "fill in your fields"
 * form on the frontend.
 */
export const SocialStudioTemplatePropSpec = Type.Object({
    /** Field name in the Remotion composition's input shape. */
    name: Type.String(),
    /** Human-readable label shown above the input. */
    label: Type.String(),
    /** Helper text shown below the input. */
    description: Nullable(Type.String()),
    /** Input control type for the editor form. */
    kind: Type.Union([
        Type.Literal('text'),
        Type.Literal('textarea'),
        Type.Literal('number'),
        Type.Literal('color'),
        Type.Literal('image'),
        Type.Literal('video'),
        Type.Literal('avatar'),
        Type.Literal('cta'),
        Type.Literal('rating'),
        Type.Literal('date'),
    ]),
    /** Required vs optional. Optional fields fall back to a sensible
     *  default in the composition (e.g. brandPrimaryColor falls back
     *  to operator's brand kit). */
    required: Type.Boolean(),
    /** Default value when the operator hasn't set one. Composition
     *  also has its own fallback chain.
     *
     *  Schema is `Type.Optional(Type.Any())` rather than `Nullable(Type.Unknown())`
     *  because Fastify's response serializer (fast-json-stringify + Ajv)
     *  rejects `{nullable: true}` without a concrete `type` — which is
     *  exactly what `Nullable(Type.Unknown())` produces. `Type.Any()`
     *  emits `{}` which is permissive and serializer-safe. */
    defaultValue: Type.Optional(Type.Any()),
    /** True when this prop should be auto-filled by the AI copy-gen
     *  step. UI hides AI-fillable props behind a "Fine-tune" disclosure. */
    aiFillable: Type.Boolean(),
})
export type SocialStudioTemplatePropSpec = Static<typeof SocialStudioTemplatePropSpec>

export const SocialStudioTemplate = Type.Object({
    ...BaseModelSchema,
    /** Stable slug used in URLs + the Remotion composition registry. */
    slug: Type.String(),
    /** Human-readable name (gallery card title). */
    name: Type.String(),
    /** One-line tagline shown on the card. */
    summary: Type.String(),
    /** Long description / sample output description for the detail page. */
    description: Type.String(),
    category: Type.Enum(SocialStudioTemplateCategory),
    aspectRatio: Type.Enum(SocialStudioTemplateAspectRatio),
    tier: Type.Enum(SocialStudioTemplateTier),
    status: Type.Enum(SocialStudioTemplateStatus),
    /** Output duration in seconds. */
    durationSec: Type.Number(),
    /** Thumbnail / preview image for the gallery card. Local asset URL
     *  or external CDN URL. */
    thumbnailUrl: Nullable(Type.String()),
    /** Optional preview video URL — autoplay loop on hover in the gallery. */
    previewVideoUrl: Nullable(Type.String()),
    /** Composition identifier — matches a registered Remotion composition
     *  in `packages/social-studio-remotion/src/compositions/<slug>.tsx`.
     *  Null when the metadata has shipped but the composition is still
     *  in development (status='draft' typically). */
    remotionCompositionId: Nullable(Type.String()),
    /** Props the operator (or AI copy-gen) must provide. */
    props: Type.Array(SocialStudioTemplatePropSpec),
    /** Approximate render cost in chargeable_action credits. Used to
     *  show "this costs ~5 credits" in the gallery before the operator
     *  commits to a render. */
    renderCostCredits: Type.Number(),
    /** Platform-level template (visible to all projects) vs project-
     *  scoped (operator-uploaded for their own use). v1 = platform-only. */
    projectId: Nullable(ApId),
    /** Free-form tags for filter / search. */
    tags: Type.Array(Type.String()),
    /** Source attribution — null for in-house, a URL for partner /
     *  purchased templates so credits + license are auditable. */
    sourceAttribution: Nullable(Type.String()),
})
export type SocialStudioTemplate = Static<typeof SocialStudioTemplate>

// ─── Request shapes ──────────────────────────────────────────────────

export const ListSocialStudioTemplatesRequest = Type.Object({
    category: Type.Optional(Type.Enum(SocialStudioTemplateCategory)),
    aspectRatio: Type.Optional(Type.Enum(SocialStudioTemplateAspectRatio)),
    tier: Type.Optional(Type.Enum(SocialStudioTemplateTier)),
    /** Include drafts — only operators on dev builds care; default false. */
    includeDrafts: Type.Optional(Type.Boolean()),
})
export type ListSocialStudioTemplatesRequest = Static<typeof ListSocialStudioTemplatesRequest>

/**
 * Render request — operator picks a template + supplies prop values.
 * Server enqueues a render job; the Remotion render worker pod (future
 * Slice) picks it up + outputs an MP4 to S3, populates the social_video
 * row that's already in the platform.
 */
export const RenderSocialStudioTemplateRequest = Type.Object({
    templateId: ApId,
    /** Prop values keyed by prop name. Server validates against the
     *  template's propSpec. */
    propValues: Type.Record(Type.String(), Type.Unknown()),
    /** Optional override of the aspect ratio for templates that
     *  support multiple. */
    aspectRatio: Type.Optional(Type.Enum(SocialStudioTemplateAspectRatio)),
})
export type RenderSocialStudioTemplateRequest = Static<typeof RenderSocialStudioTemplateRequest>
