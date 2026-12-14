import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Channel the template is designed for. Purely descriptive — the renderer
 * doesn't enforce channel-specific rules (the flow delivering the message
 * is responsible for Twilio vs SendGrid vs whatever).
 */
export enum MessageTemplateChannel {
    EMAIL = 'email',
    SMS = 'sms',
    MMS = 'mms',
    RCS = 'rcs',
    PUSH = 'push',
    WHATSAPP = 'whatsapp',
    WEBCHAT = 'webchat',
    /** Generic — used when a rule's action prompt doesn't map to a channel */
    AGENT_PROMPT = 'agent_prompt',
    CUSTOM = 'custom',
}

// ─── RCS structured payload ─────────────────────────────────────────
// Defined at the top of this file to avoid cross-file imports; per
// repo convention (circular-import crash history between
// clawdbot-engagement-rule.ts ⇄ clawdbot-contact.ts) new shared
// types for templates stay local.

/**
 * A single tap-action attached to an RCS suggestion chip. RCS suggestions
 * render as quick-reply buttons on the carrier side.
 */
export const RcsSuggestionAction = Type.Union([
    Type.Object({ kind: Type.Literal('reply'), postbackData: Type.String() }),
    Type.Object({ kind: Type.Literal('open_url'), url: Type.String() }),
    Type.Object({ kind: Type.Literal('dial'), phoneNumber: Type.String() }),
])
export type RcsSuggestionAction = Static<typeof RcsSuggestionAction>

export const RcsSuggestion = Type.Object({
    /** Button label shown to the user. RCS spec caps this at 25 chars. */
    text: Type.String(),
    action: RcsSuggestionAction,
})
export type RcsSuggestion = Static<typeof RcsSuggestion>

export const RcsCard = Type.Object({
    title: Type.String(),
    description: Type.Optional(Type.String()),
    /** Image or video asset rendered on the card. */
    mediaAssetId: Type.Optional(ApId),
    /**
     * Optional pool of brand-approved images the AI is allowed to pick
     * from when "Auto-pick image" is invoked. When unset, the picker
     * falls back to the project's media library.
     */
    mediaCandidates: Type.Optional(Type.Array(ApId, { maxItems: 8 })),
    suggestions: Type.Optional(Type.Array(RcsSuggestion)),
})
export type RcsCard = Static<typeof RcsCard>

export const RcsContent = Type.Object({
    layout: Type.Union([Type.Literal('text'), Type.Literal('card'), Type.Literal('carousel')]),
    /** Required for 'card' (1 card) and 'carousel' (2–10 cards). */
    cards: Type.Optional(Type.Array(RcsCard)),
    /** Standalone suggestion chips for the 'text' layout. */
    suggestions: Type.Optional(Type.Array(RcsSuggestion)),
})
export type RcsContent = Static<typeof RcsContent>

/**
 * Rendered RCS payload — identical shape to RcsContent except each
 * `mediaAssetId` has been resolved to a concrete URL (`mediaUrl`).
 */
export const RenderedRcsCard = Type.Object({
    title: Type.String(),
    description: Type.Optional(Type.String()),
    mediaUrl: Type.Optional(Type.String()),
    suggestions: Type.Optional(Type.Array(RcsSuggestion)),
})
export type RenderedRcsCard = Static<typeof RenderedRcsCard>

export const RenderedRcsPayload = Type.Object({
    layout: Type.Union([Type.Literal('text'), Type.Literal('card'), Type.Literal('carousel')]),
    cards: Type.Optional(Type.Array(RenderedRcsCard)),
    suggestions: Type.Optional(Type.Array(RcsSuggestion)),
})
export type RenderedRcsPayload = Static<typeof RenderedRcsPayload>

/**
 * A variant of a message template — used for A/B testing.
 *
 * Each template has at least one variant (the default). Additional
 * variants get a weight that controls how often they're selected.
 * Assignment is deterministic per contact (seeded hash) so the same
 * customer always sees the same variant, but distribution across
 * the population follows the weights.
 */
export const MessageTemplateVariant = Type.Object({
    id: Type.String(),
    name: Type.String(),
    subject: Nullable(Type.String()),
    body: Type.String(),
    /** Relative weight for selection. Default 1. 0 = disabled. */
    weight: Type.Number(),
    /** Human label for tracking in analytics (e.g. "v2-emoji", "control") */
    label: Nullable(Type.String()),
    /** Media asset IDs for MMS/RCS/EMAIL attachments on this variant. */
    mediaAssetIds: Type.Optional(Type.Array(ApId)),
    /** RCS structured payload override for this variant (RCS channel only). */
    rcsContent: Type.Optional(RcsContent),
})
export type MessageTemplateVariant = Static<typeof MessageTemplateVariant>

/**
 * A reusable message template with placeholder syntax that the renderer
 * hydrates from the contact profile + extras (promo, brand constants).
 *
 * Placeholder vocabulary (single-brace, ICU-style):
 *   {contact.name}          — from contact row
 *   {contact.phone}
 *   {contact.segment}
 *   {contact.lifetimeValue}
 *   {memory.preference.food}       — first value in that preference bucket
 *   {memory.preferences.food[0]}   — explicit index
 *   {memory.fact[0]}               — highest-importance fact content
 *   {memory.topFact}               — alias for fact[0]
 *   {pattern.typicalDay}
 *   {pattern.orderFrequency}
 *   {pattern.daysSinceLastOrder}
 *   {pattern.topItem}              — first top item
 *   {pattern.avgOrderValue}
 *   {promotion.code}               — filled by flow before sending
 *   {promotion.discountValue}
 *   {promotion.expiresAt}
 *   {brand.name}                   — from project-level constants
 *
 * Unknown/missing placeholders render as an empty string and are tracked
 * in the renderer output so the frontend preview can flag them.
 */
export const ClawdbotMessageTemplate = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    name: Type.String(),
    description: Nullable(Type.String()),
    channel: Type.Enum(MessageTemplateChannel),
    /** Subject line (email only, optional for other channels) */
    subject: Nullable(Type.String()),
    /** Main body text with placeholders */
    body: Type.String(),
    /**
     * Declared placeholder variables. Informational — used by the UI
     * variable-picker. The renderer operates on whatever placeholders
     * actually appear in the body.
     */
    placeholders: Type.Array(Type.String()),
    /**
     * Sample context used for the preview pane. Frontend stores realistic
     * fake data here so designers can see the rendered output without
     * looking up a real contact.
     */
    sampleContext: Nullable(Type.Unknown()),
    /**
     * A/B testing variants. When empty, renders use subject/body directly.
     * When populated, the renderer picks one deterministically per contact
     * based on weight. The primary subject/body act as the implicit control.
     */
    variants: Type.Array(MessageTemplateVariant),
    /** Media assets attached to the primary body. Applies to MMS/RCS/EMAIL. */
    mediaAssetIds: Type.Optional(Type.Array(ApId)),
    /** Structured RCS payload. Only populated when channel === RCS. */
    rcsContent: Type.Optional(RcsContent),
    createdById: Nullable(Type.String()),
    /**
     * Seeded system template. System templates can be edited (look & feel,
     * branding, copy) but cannot be deleted, and a `systemKey` keeps them
     * upgradable across seeder runs. User-created templates have
     * isSystem=false and no systemKey.
     */
    isSystem: Type.Optional(Type.Boolean()),
    systemKey: Nullable(Type.String()),
    /**
     * Category bucket used by the rule editor to group templates by intent
     * (winback, welcome, birthday, receipt, promotional, plain). Operators
     * can set this on their own templates too. Free-form string for forward
     * compat — UI surfaces a curated list.
     */
    category: Nullable(Type.String()),
})
export type ClawdbotMessageTemplate = Static<typeof ClawdbotMessageTemplate>

export const CreateMessageTemplateRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    description: Type.Optional(Type.String()),
    channel: Type.Enum(MessageTemplateChannel),
    subject: Type.Optional(Type.String()),
    body: Type.String({ minLength: 1 }),
    placeholders: Type.Optional(Type.Array(Type.String())),
    sampleContext: Type.Optional(Type.Unknown()),
    variants: Type.Optional(Type.Array(MessageTemplateVariant)),
    mediaAssetIds: Type.Optional(Type.Array(ApId)),
    rcsContent: Type.Optional(RcsContent),
})
export type CreateMessageTemplateRequest = Static<typeof CreateMessageTemplateRequest>

export const UpdateMessageTemplateRequest = Type.Partial(Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    description: Nullable(Type.String()),
    channel: Type.Enum(MessageTemplateChannel),
    subject: Nullable(Type.String()),
    body: Type.String({ minLength: 1 }),
    placeholders: Type.Array(Type.String()),
    sampleContext: Type.Unknown(),
    variants: Type.Array(MessageTemplateVariant),
    mediaAssetIds: Type.Array(ApId),
    rcsContent: Nullable(RcsContent),
    category: Nullable(Type.String()),
}))
export type UpdateMessageTemplateRequest = Static<typeof UpdateMessageTemplateRequest>

/**
 * Render a template against a real contact's memory profile plus any
 * extra context (promo data, brand constants, flow-provided variables).
 */
export const RenderMessageTemplateRequest = Type.Object({
    /**
     * Contact to resolve the memory profile against. Optional — when
     * omitted, the render degrades to extras-only (equivalent to a
     * preview using `extras` as sampleContext). Flows that don't have
     * a contact in scope (e.g. broadcast sends) omit this.
     */
    contactId: Type.Optional(Type.String()),
    /**
     * Extra context merged over the profile. Flows use this to pass in
     * promo codes, discount values, and brand metadata before sending.
     * Keys here shadow computed profile values.
     */
    extras: Type.Optional(Type.Unknown()),
})
export type RenderMessageTemplateRequest = Static<typeof RenderMessageTemplateRequest>

/**
 * Preview a template using the stored sampleContext (or an ad-hoc one)
 * without needing a real contact. Used by the editor's live preview pane.
 *
 * Supports variant-specific preview during A/B testing editing.
 */
export const PreviewMessageTemplateRequest = Type.Object({
    sampleContext: Type.Optional(Type.Unknown()),
    /** Render a specific variant by id (ignores weighted selection). */
    variantId: Type.Optional(Type.String()),
    /** Seed for variant selection — defaults to 'preview'. */
    seedContactId: Type.Optional(Type.String()),
})
export type PreviewMessageTemplateRequest = Static<typeof PreviewMessageTemplateRequest>

/**
 * Generate RCS carousel cards (or a single card) from a natural-language
 * prompt. Returns card shells the editor drops into the carousel — media
 * must still be picked by the user since images aren't generated.
 */
export const GenerateRcsCarouselRequest = Type.Object({
    prompt: Type.String({ minLength: 1, maxLength: 2000 }),
    /** Number of cards to generate. 1 = regenerate a single card. */
    count: Type.Integer({ minimum: 1, maximum: 10 }),
    /** Optional category preset that seeds channel-specific guardrails. */
    category: Type.Optional(Type.Union([
        Type.Literal('promo'),
        Type.Literal('event'),
        Type.Literal('announcement'),
        Type.Literal('product_drop'),
        Type.Literal('general'),
    ])),
    /** Optional brand name to reference in copy. */
    brandName: Type.Optional(Type.String({ maxLength: 100 })),
})
export type GenerateRcsCarouselRequest = Static<typeof GenerateRcsCarouselRequest>

export const GenerateRcsCarouselResponse = Type.Object({
    cards: Type.Array(RcsCard),
})
export type GenerateRcsCarouselResponse = Static<typeof GenerateRcsCarouselResponse>

/**
 * Pick the best image for an RCS card. If `candidateAssetIds` is supplied,
 * the picker is constrained to that pool (Option 1 — brand-safe). When
 * empty, it pulls the most recent N images from the project library
 * (Option 2 — discovery). Either way, a vision LLM scores them against
 * the card text and returns the winner.
 */
export const PickRcsMediaRequest = Type.Object({
    cardTitle: Type.String({ minLength: 1, maxLength: 200 }),
    cardDescription: Type.Optional(Type.String({ maxLength: 500 })),
    /** Brand-approved candidate pool. When omitted, library is searched. */
    candidateAssetIds: Type.Optional(Type.Array(ApId, { maxItems: 8 })),
    /** Library scan cap when no candidates are provided. Default 20. */
    libraryLimit: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })),
})
export type PickRcsMediaRequest = Static<typeof PickRcsMediaRequest>

export const PickRcsMediaResponse = Type.Object({
    /** Null when no usable candidates were found (e.g. empty library). */
    assetId: Type.Union([ApId, Type.Null()]),
    /** Short LLM-provided rationale, useful for UX hover text. */
    reason: Type.Optional(Type.String()),
    /** "candidates" or "library" — surfaces in the UI as a small badge. */
    source: Type.Union([Type.Literal('candidates'), Type.Literal('library')]),
})
export type PickRcsMediaResponse = Static<typeof PickRcsMediaResponse>

/**
 * Severity of a channel-policy violation returned by the renderer.
 * INFO = soft hint, WARNING = exceeds soft limit, ERROR = exceeds hard limit
 * (will be truncated or will fail to send downstream).
 */
export enum ChannelPolicyWarningSeverity {
    INFO = 'info',
    WARNING = 'warning',
    ERROR = 'error',
}

export const ChannelPolicyWarning = Type.Object({
    severity: Type.Enum(ChannelPolicyWarningSeverity),
    code: Type.String(),
    message: Type.String(),
})
export type ChannelPolicyWarning = Static<typeof ChannelPolicyWarning>

/**
 * Read-only snapshot of what the policies look like for a given channel.
 * Returned by the /channel-policies endpoint so the frontend can show
 * char counters and constraint hints without hardcoding values.
 */
export const ChannelPolicy = Type.Object({
    channel: Type.Enum(MessageTemplateChannel),
    maxChars: Nullable(Type.Number()),
    hardMaxChars: Nullable(Type.Number()),
    supportsHtml: Type.Boolean(),
    supportsSubject: Type.Boolean(),
    requiresSubject: Type.Boolean(),
    supportsMedia: Type.Boolean(),
    maxMediaCount: Nullable(Type.Number()),
    notes: Type.Array(Type.String()),
})
export type ChannelPolicy = Static<typeof ChannelPolicy>

export const RenderedMessageTemplate = Type.Object({
    subject: Nullable(Type.String()),
    body: Type.String(),
    /**
     * Placeholders that appeared in the template but couldn't be resolved
     * from the provided context. Lets the UI highlight gaps before sending.
     */
    unresolvedPlaceholders: Type.Array(Type.String()),
    /**
     * Channel-policy violations: char limits exceeded, HTML in SMS,
     * missing required subject, etc.
     */
    policyWarnings: Type.Array(ChannelPolicyWarning),
    /**
     * ID of the variant that was selected during render. Null when
     * the template has no variants (the primary body was used).
     */
    selectedVariantId: Nullable(Type.String()),
    /**
     * Human-readable label of the selected variant (e.g. "control", "v2-emoji").
     */
    selectedVariantLabel: Nullable(Type.String()),
    /**
     * Resolved media asset URLs for MMS/RCS/EMAIL attachments. Ordering
     * matches the template's `mediaAssetIds` / selected variant's list.
     * Empty when the template has no media or the channel doesn't support it.
     */
    mediaUrls: Type.Array(Type.String()),
    /**
     * Resolved RCS payload with `mediaAssetId` fields substituted for
     * concrete URLs. Null when channel !== RCS or no rcsContent is set.
     */
    rcsPayload: Nullable(RenderedRcsPayload),
    /**
     * Blocking policy violations that MUST fail the render downstream
     * (e.g. carousel with 1 card, suggestion text > 25 chars). These are
     * structurally identical to `policyWarnings` but segregated so the
     * delivery layer can reject before attempting send.
     */
    blockingErrors: Type.Array(ChannelPolicyWarning),
})
export type RenderedMessageTemplate = Static<typeof RenderedMessageTemplate>
