import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, DiscriminatedUnion, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Landing page builder — drag/drop block-based pages a business owner
 * can publish at growth.thinkfleet.ai/p/:slug. Each page is a list of
 * typed blocks; rendering is server-side (no JS bundle) for speed and
 * SEO. Form submissions land in the Customer table the same way the
 * QR capture flow does.
 */

/**
 * Breakpoint keys used by per-device overrides. Mirrors the editor's
 * DeviceKind so renderers and the editor agree on the names.
 *
 * Pixel breakpoints (matching the editor's DeviceShell widths):
 *   mobile  : 0 – 640px
 *   tablet  : 641 – 1024px
 *   desktop : 1025+ px
 */
export type LandingBreakpoint = 'mobile' | 'tablet' | 'desktop'

export const LANDING_BREAKPOINT_PX: { mobile: number, tablet: number } = {
    mobile: 640,
    tablet: 1024,
}

/**
 * Per-device override map for a pixel value. Used by the responsive
 * shape below. Optional keys: any subset can be set; the resolver
 * falls back through desktop → tablet → mobile → caller-provided
 * fallback so partial configs still produce a sensible number.
 */
export const ResponsivePixelOverrides = Type.Object({
    mobile: Type.Optional(Type.Number()),
    tablet: Type.Optional(Type.Number()),
    desktop: Type.Optional(Type.Number()),
})
export type ResponsivePixelOverrides = Static<typeof ResponsivePixelOverrides>

/**
 * A pixel value that's either:
 *   - a flat number applied at every breakpoint (default), or
 *   - an object with per-breakpoint overrides (opt-in via the
 *     editor's "Customize per device" toggle).
 *
 * Backward compatible: existing blocks store a plain number; the union
 * accepts both shapes so no data migration is needed.
 */
export const ResponsivePixelValue = Type.Union([
    Type.Number(),
    ResponsivePixelOverrides,
])
export type ResponsivePixelValue = Static<typeof ResponsivePixelValue>

/**
 * Resolve a possibly-responsive pixel value at a specific breakpoint.
 * Falls back through desktop → tablet → mobile → caller fallback so
 * partially configured responsive values still produce a sensible
 * number. Returns the fallback for null/undefined input.
 */
export function resolveResponsivePixel(
    value: ResponsivePixelValue | null | undefined,
    breakpoint: LandingBreakpoint,
    fallback: number,
): number {
    if (value == null) return fallback
    if (typeof value === 'number') return value
    return value[breakpoint] ?? value.desktop ?? value.tablet ?? value.mobile ?? fallback
}

/**
 * True when a ResponsivePixelValue is the per-device object form.
 * Lets editors render the right UI without re-doing the typeof check.
 */
export function isResponsivePixelOverrides(
    value: ResponsivePixelValue | null | undefined,
): value is ResponsivePixelOverrides {
    return value != null && typeof value === 'object'
}

export enum LandingBlockKind {
    /** Top-of-page masthead — logo (defaults to brand-kit logoUrl) on the left,
     *  optional headline + nav links, optional CTA on the right. The first
     *  block on most pages; pulls colors from the project brand kit by
     *  default so a single Brand Kit edit re-skins every page. */
    HEADER = 'header',
    HERO = 'hero',
    TEXT = 'text',
    IMAGE = 'image',
    BUTTON = 'button',
    FORM = 'form',
    DIVIDER = 'divider',
    VIDEO = 'video',
    SPACER = 'spacer',
    /** Gated discount-code reveal — phone+email + SMS verification → reveal a static or
     *  flow-driven discount code. Per-phone/email cap. See PromoClaim entity. */
    PROMO_CLAIM = 'promo_claim',
    /** Loyalty membership card — points balance + tier + progress bar to next tier.
     *  Resolves customer-specific values from memory when ?c= token is present;
     *  falls back to the operator-authored sample values otherwise. */
    LOYALTY_CARD = 'loyalty_card',
    /** Reward tier list — N rewards with icon + name + points-to-redeem + claim CTA. */
    REWARD_TIER = 'reward_tier',
    /** Countdown clock — counts down to a target datetime. Auto-hides or swaps to
     *  expired-text after the deadline. */
    COUNTDOWN = 'countdown',
    /** Stamp card — N total stamps with M filled, "claim free [reward]" at the end. */
    STAMP_CARD = 'stamp_card',
    /** State-driven message banner — info / success / warning / win-back variants. Used for
     *  "We miss you!", "You're close!", "It's Friday!" style FOMO copy. */
    STATE_MESSAGE = 'state_message',
    /** Memory-aware reorder card — pulls customer's top item / typical day / last order from
     *  memory and shows "Time for your usual {pattern.topItem}?" with a reorder CTA. Falls
     *  back to operator-authored generic copy when no customer is identified. */
    PERSONALIZED_REORDER = 'personalized_reorder',
    /** Phone-lookup block — anonymous visitor enters their phone, we look them up in the
     *  project's customer table and send them a personalized magic-link SMS. Clicking the
     *  link lands them back on the same page with a verified ?c= token, identifying them
     *  for future visits. Solves the shared-QR-sticker problem: the FIRST scan can't carry
     *  a token, but this block lets the customer self-identify in 30 seconds. */
    WELCOME_BACK = 'welcome_back',
    /** Member-portal: active promotions the customer can claim. Reads the
     *  customer's open Promotion rows (codes minted by engagement rules,
     *  punch-card completions, birthday workers, etc.) and shows them as
     *  copy-to-clipboard cards. Falls back to a "no offers yet" state when
     *  the customer has none. */
    ACTIVE_PROMOTIONS = 'active_promotions',
    /** Member-portal: referral invite. Surfaces the customer's referral code
     *  + share URL with copy / share buttons. Shows reward-per-referral copy
     *  the operator controls. */
    REFERRAL_INVITE = 'referral_invite',
    /** Member-portal: recent member activity. Last N points / punch /
     *  redemption / promotion events for the customer, rendered as a
     *  compact feed. Read from clawdbot_contact_event. */
    MEMBER_ACTIVITY = 'member_activity',
}

/**
 * Configurable CTA — every new block uses this so a button can point at
 * any external destination (Shopify, Square / Toast online ordering,
 * DoorDash, deep links, internal pages, `tel:` / `mailto:`).
 */
export const LandingCta = Type.Object({
    label: Type.String(),
    url: Type.String(),
    /** Open in same tab vs new tab. Default '_self'. */
    target: Type.Optional(Type.Union([Type.Literal('_self'), Type.Literal('_blank')])),
    /** Visual style. */
    variant: Type.Optional(Type.Union([
        Type.Literal('primary'),
        Type.Literal('secondary'),
        Type.Literal('outline'),
        Type.Literal('ghost'),
    ])),
    /** Optional icon name from lucide-react (e.g. "ShoppingCart", "Phone"). Renderer maps to inline SVG. */
    iconName: Type.Optional(Nullable(Type.String())),
})
export type LandingCta = Static<typeof LandingCta>

export enum PromoCodeMode {
    /** Same code revealed to every successful claimant. */
    STATIC = 'static',
    /** Invoke an Activepieces flow synchronously per claim — flow returns
     *  { code: string }. Lets operators wire to Shopify/Square/Woo to
     *  generate a unique code per customer. */
    FLOW = 'flow',
}

/**
 * Verification SMS / email transport — three-tier discriminated union.
 *
 *   `default` — zero-config; uses the project's CommunicationsDefaults
 *               (see communications-defaults-service). Direct Twilio
 *               via the project's default SMS sender number.
 *   `piece`   — operator picks a specific piece + connection (Twilio,
 *               Bandwidth, Telnyx, Resend, Postmark…). Server invokes
 *               the action directly via the single-action engine.
 *   `flow`    — operator picks an existing flow that handles delivery.
 *               Used for branching / fallback / multi-step delivery.
 *
 * Defaults to `mode: 'default'` when the field is absent so existing
 * promo blocks keep working with no migration.
 */
const VerificationDelivery = Type.Union([
    Type.Object({
        mode: Type.Literal('default'),
    }),
    Type.Object({
        mode: Type.Literal('piece'),
        pieceName: Type.String({ minLength: 1, maxLength: 200 }),
        actionName: Type.String({ minLength: 1, maxLength: 200 }),
        connectionId: ApId,
        /** Field map: piece-action input prop -> template string. The
         *  template is rendered with runtime context like
         *  {phone}, {code}, {brandName}, {body}. Operators customise To
         *  / From / Body etc. without us hard-coding a per-piece
         *  contract. */
        props: Type.Record(Type.String(), Type.String()),
    }),
    Type.Object({
        mode: Type.Literal('flow'),
        flowId: ApId,
    }),
])
export type VerificationDelivery = Static<typeof VerificationDelivery>

/**
 * Customer-data lookup source for memory-aware blocks (LOYALTY_CARD,
 * STAMP_CARD, REWARD_TIER, PERSONALIZED_REORDER). Same three-tier
 * pattern as VerificationDelivery, applied to lookups instead of
 * sends.
 *
 *   `memory` — read internal CustomerMemoryProfile (default, no
 *              external call).
 *   `piece`  — invoke a single piece action directly (e.g.
 *              square.get_loyalty_account_by_phone). Returns the
 *              piece action's typed shape; renderer uses path
 *              expressions like `{piece.balance}` against the result.
 *   `flow`   — invoke a flow built off the customer_lookup_request
 *              trigger; expects CustomerMemoryProfile-shaped output
 *              from the Return Customer Memory action.
 *
 * Defaults to `source: 'memory'` when absent.
 */
const CustomerLookup = Type.Union([
    Type.Object({
        source: Type.Literal('memory'),
    }),
    Type.Object({
        source: Type.Literal('piece'),
        pieceName: Type.String({ minLength: 1, maxLength: 200 }),
        actionName: Type.String({ minLength: 1, maxLength: 200 }),
        connectionId: ApId,
        /** Field map: piece-action input prop -> template string
         *  rendered with {phone}, {email}, {customerId} etc. */
        props: Type.Record(Type.String(), Type.String()),
    }),
    Type.Object({
        source: Type.Literal('flow'),
        flowId: ApId,
    }),
])
export type CustomerLookup = Static<typeof CustomerLookup>

const HeaderNavLink = Type.Object({
    label: Type.String(),
    url: Type.String(),
})

const HeaderBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.HEADER),
    /** Logo image URL. When null/empty, the renderer falls back to the
     *  project brand kit's logoUrl. Lets operators override per-page
     *  (e.g. seasonal variant) without uploading every time. */
    logoUrl: Nullable(Type.String()),
    /** Optional max-height for the logo image in pixels. Width auto-fits
     *  to preserve aspect ratio. When undefined/null the renderer uses
     *  its default (36px). 16 floor avoids invisible logos; 200 ceiling
     *  keeps the header from dominating short pages.
     *
     *  Accepts either a flat number (applies at every breakpoint) OR
     *  a per-device override object ({ mobile, tablet, desktop }). The
     *  editor's "Customize per device" toggle converts between the two.
     *  Backward compatible with pre-Phase-4-responsive landing pages. */
    logoMaxHeight: Type.Optional(Type.Union([
        Type.Number({ minimum: 16, maximum: 200 }),
        ResponsivePixelOverrides,
        Type.Null(),
    ])),
    /** Optional company / page headline rendered next to the logo.
     *  Falls back to the brand-kit displayName when null. */
    headline: Nullable(Type.String()),
    /** Optional nav links (max 4 — past that the bar gets too dense). */
    navLinks: Type.Array(HeaderNavLink, { maxItems: 4 }),
    /** Optional CTA button on the right (e.g. "Book now", "Call us"). */
    cta: Nullable(LandingCta),
    /** Sticky-top behavior. When true the header pins on scroll. Default false. */
    sticky: Type.Boolean(),
    /** Visual variant — which background style to use. 'transparent' lets the page
     *  hero show through; 'brand' uses brand-kit primary color; 'light' / 'dark'
     *  are explicit overrides. */
    variant: Type.Union([
        Type.Literal('transparent'),
        Type.Literal('light'),
        Type.Literal('dark'),
        Type.Literal('brand'),
    ]),
})

const HeroBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.HERO),
    heading: Type.String(),
    subheading: Nullable(Type.String()),
    backgroundImageUrl: Nullable(Type.String()),
    ctaLabel: Nullable(Type.String()),
    ctaUrl: Nullable(Type.String()),
})

const TextBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.TEXT),
    content: Type.String(),
    align: Type.Optional(Type.Union([Type.Literal('left'), Type.Literal('center'), Type.Literal('right')])),
})

const ImageBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.IMAGE),
    src: Type.String(),
    alt: Nullable(Type.String()),
    fullWidth: Type.Optional(Type.Boolean()),
})

const ButtonBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.BUTTON),
    label: Type.String(),
    url: Type.String(),
    variant: Type.Optional(Type.Union([Type.Literal('primary'), Type.Literal('outline')])),
    align: Type.Optional(Type.Union([Type.Literal('left'), Type.Literal('center'), Type.Literal('right')])),
})

const FormBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.FORM),
    heading: Nullable(Type.String()),
    submitLabel: Type.String(),
    successMessage: Type.String(),
    fields: Type.Object({
        name: Type.Boolean(),
        phone: Type.Boolean(),
        email: Type.Boolean(),
        address: Type.Boolean(),
        notes: Type.Boolean(),
    }),
    smsConsent: Type.Boolean(),
})

const DividerBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.DIVIDER),
})

const VideoBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.VIDEO),
    /** YouTube watch URL or YouTube embed URL — auto-rewritten on render. */
    url: Type.String(),
})

const SpacerBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.SPACER),
    /** Height in px (24-200 reasonable). */
    height: Type.Number(),
})

const PromoClaimBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.PROMO_CLAIM),
    /** Hero copy shown before the customer enters their info. */
    headline: Type.String(),
    description: Nullable(Type.String()),
    /** Small print under the form (e.g. "Limit 1 per customer. New customers only."). */
    finePrint: Nullable(Type.String()),
    codeMode: Type.Enum(PromoCodeMode),
    /** Used when codeMode=STATIC. */
    staticCode: Nullable(Type.String()),
    /** Used when codeMode=FLOW. The flow's Return Response must include
     *  `{ code: string }`. We invoke synchronously via syncFlowRunner. */
    flowId: Nullable(ApId),
    /** How many claims a single phone or email can make. Default 1. */
    perPersonLimit: Type.Number(),
    /** ISO date string. Block hides itself + claim API rejects after this. */
    expiresAt: Nullable(Type.String()),
    /** Body text shown when revealing the code. {{code}} interpolates. */
    revealMessage: Type.String(),
    /** Optional URL to redirect the customer to after reveal (instead of staying on the page). */
    successRedirectUrl: Nullable(Type.String()),
    termsAndConditions: Nullable(Type.String()),
    /** Customer-facing button labels. */
    submitLabel: Type.String(),
    verifyLabel: Type.String(),
    /** Verification SMS template — points at a row in message_template.
     *  When null, the renderer uses the built-in body
     *  ("Your code for {brandName} is {code}. Expires in {expiresMinutes} min."). */
    verificationMessageTemplateId: Type.Optional(Nullable(ApId)),
    /** How the verification SMS is delivered. Three-tier discriminated
     *  union (default | piece | flow). When absent, treated as `default`
     *  for backwards compatibility with existing promo blocks. */
    verificationDelivery: Type.Optional(VerificationDelivery),
})
export type PromoClaimBlock = Static<typeof PromoClaimBlock>

// ─── New polished blocks (loyalty / FOMO / win-back / personalization) ────

const LoyaltyCardBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.LOYALTY_CARD),
    /** Brand label above the card ("PIE PASS", "REWARDS"). */
    eyebrow: Nullable(Type.String()),
    /** Member-name template — supports `{contact.name}` placeholder. */
    memberNameTemplate: Type.String(),
    /** Member-tier label (e.g. "Gold", "Crust Captain"). Supports `{memory.tier}`. */
    tierLabel: Type.String(),
    /** Current points — supports `{memory.points}`. */
    pointsTemplate: Type.String(),
    /** Points needed to reach the next tier. Supports `{memory.pointsToNextTier}`. */
    pointsToNextTier: Type.Number(),
    /** Total points required for the next tier (for progress bar denominator). */
    nextTierTotal: Type.Number(),
    /** Sub-line under the progress bar — supports placeholders. */
    progressLabelTemplate: Type.String(),
    /** Background style — solid color from theme or custom hex. */
    bgStyle: Type.Union([Type.Literal('theme-primary'), Type.Literal('theme-accent'), Type.Literal('gradient'), Type.Literal('image')]),
    /** Used when bgStyle='image'. */
    backgroundImageUrl: Nullable(Type.String()),
    /** Optional CTA below the card. */
    cta: Nullable(LandingCta),
    /** Where customer-specific values (tier / points / pointsToNextTier)
     *  come from. When absent, treated as `source: 'memory'`. */
    lookup: Type.Optional(CustomerLookup),
})

const RewardTierBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.REWARD_TIER),
    heading: Type.String(),
    /** Layout — vertical stack vs horizontal scroll on mobile. */
    layout: Type.Union([Type.Literal('list'), Type.Literal('grid'), Type.Literal('horizontal')]),
    rewards: Type.Array(Type.Object({
        id: Type.String(),
        iconName: Nullable(Type.String()),
        name: Type.String(),
        description: Nullable(Type.String()),
        pointsRequired: Type.Number(),
        cta: LandingCta,
    })),
    /** Where the customer's points balance comes from for the
     *  "Redeemable now" / "X points away" calculations the renderer
     *  does. When absent, treated as `source: 'memory'`. */
    lookup: Type.Optional(CustomerLookup),
})

const CountdownBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.COUNTDOWN),
    heading: Type.String(),
    subheading: Nullable(Type.String()),
    /** ISO datetime string. */
    targetIso: Type.String(),
    /** Shown after target passes. */
    expiredText: Type.String(),
    /** Hide the entire block once expired (vs. show expiredText). */
    hideAfterExpired: Type.Boolean(),
    cta: Nullable(LandingCta),
    bgStyle: Type.Union([Type.Literal('theme-primary'), Type.Literal('theme-accent'), Type.Literal('solid')]),
})

const StampCardBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.STAMP_CARD),
    heading: Type.String(),
    subheading: Nullable(Type.String()),
    totalStamps: Type.Number(),
    /** Currently filled — supports `{memory.stamps}`. We parse the resolved number. */
    filledStampsTemplate: Type.String(),
    /** Reward earned at full card. */
    rewardLabel: Type.String(),
    /** Lucide icon name for the stamp. Default 'Pizza' — operator-friendly. */
    stampIconName: Type.String(),
    cta: Nullable(LandingCta),
    /** Where the filled-stamps count comes from. When absent, treated
     *  as `source: 'memory'`. */
    lookup: Type.Optional(CustomerLookup),
})

const StateMessageBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.STATE_MESSAGE),
    variant: Type.Union([
        Type.Literal('info'),
        Type.Literal('success'),
        Type.Literal('warning'),
        Type.Literal('winback'),
        Type.Literal('fomo'),
    ]),
    heading: Type.String(),
    body: Type.String(),
    iconName: Nullable(Type.String()),
    cta: Nullable(LandingCta),
})

const PersonalizedReorderBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.PERSONALIZED_REORDER),
    /** Headline shown when we resolved customer memory. Supports `{contact.name}`,
     *  `{pattern.topItem}`, `{pattern.daysSinceLastOrder}`, `{pattern.typicalDay}`. */
    headlineTemplate: Type.String(),
    /** Body text — same placeholders. */
    bodyTemplate: Type.String(),
    /** Fallback headline when no customer token is present (or memory empty). */
    fallbackHeadline: Type.String(),
    /** Fallback body. */
    fallbackBody: Type.String(),
    /** Reorder CTA — points to whatever ordering platform the operator uses. */
    cta: LandingCta,
    /** Show only when memory is resolved (hide entirely for anonymous visitors). */
    hideWhenAnonymous: Type.Boolean(),
    /** Where pattern data (topItem, typicalDay, daysSinceLastOrder)
     *  comes from. When absent, treated as `source: 'memory'`. */
    lookup: Type.Optional(CustomerLookup),
})

const WelcomeBackBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.WELCOME_BACK),
    /** Block heading (e.g., "Welcome back?"). */
    heading: Type.String(),
    /** Description shown above the phone input. */
    description: Type.String(),
    /** Phone-input field label. */
    phoneLabel: Type.String(),
    /** Submit button label. */
    submitLabel: Type.String(),
    /** Confirmation message shown after submit (always shown — same wording whether the
     *  number is on file or not, to prevent enumeration of the customer table). */
    confirmMessage: Type.String(),
    /** Hide the block entirely once the visitor is identified (recommended). When false,
     *  the block stays visible but renders an "already identified" state. */
    hideWhenIdentified: Type.Boolean(),
    /** Magic-link SMS body. Supports `{link}` (required) and `{contact.firstName}`. */
    smsBodyTemplate: Type.String(),
    /** Link expiration in minutes. Default 30. */
    linkExpirationMinutes: Type.Number(),
})

// ─── Member-portal blocks ────────────────────────────────────────────

const ActivePromotionsBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.ACTIVE_PROMOTIONS),
    heading: Type.String(),
    subheading: Nullable(Type.String()),
    /** Layout — vertical stack or 2-column grid. */
    layout: Type.Union([Type.Literal('list'), Type.Literal('grid')]),
    /** Maximum promotions to show. Renderer truncates. */
    maxItems: Type.Number(),
    /** Empty-state message when the customer has no active promotions. */
    emptyHeading: Type.String(),
    emptyBody: Type.String(),
    /** Hide the block entirely (vs. show empty state) when no customer is identified. */
    hideWhenAnonymous: Type.Boolean(),
    /** CTA button label on each promotion card (e.g., "Copy code"). */
    copyLabel: Type.String(),
    /** Optional accent color override; falls back to brand-kit primary. */
    accentColor: Nullable(Type.String()),
})

const ReferralInviteBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.REFERRAL_INVITE),
    heading: Type.String(),
    subheading: Nullable(Type.String()),
    /** Body explaining the reward, supports {referral.rewardCopy}. */
    rewardCopy: Type.String(),
    /** Share text (used by navigator.share() and the copy-link button). Supports
     *  {referral.code}, {referral.url}, {brand.name}. */
    shareTextTemplate: Type.String(),
    /** Button labels. */
    copyCodeLabel: Type.String(),
    copyLinkLabel: Type.String(),
    /** Hide entirely when the customer has no referral code yet (we lazy-mint
     *  on first view; this is a fallback for unsupported lookups). */
    hideWhenAnonymous: Type.Boolean(),
})

const MemberActivityBlock = Type.Object({
    id: Type.String(),
    kind: Type.Literal(LandingBlockKind.MEMBER_ACTIVITY),
    heading: Type.String(),
    subheading: Nullable(Type.String()),
    /** Max items to render. */
    maxItems: Type.Number(),
    /** Empty-state body. */
    emptyHeading: Type.String(),
    emptyBody: Type.String(),
    hideWhenAnonymous: Type.Boolean(),
    /** Filter to a subset of event types (empty = all member-relevant types). */
    eventTypes: Type.Optional(Type.Array(Type.String())),
})

// Discriminated union over `kind`. Uses the shared DiscriminatedUnion
// helper which emits `oneOf + discriminator` so AJV's discriminator
// branch-selection (server.ts customOptions.discriminator: true) picks
// the matching branch up-front by `kind` and validates against just
// that branch — avoiding the cross-branch `removeAdditional: 'all'`
// mutation bug that plain `Type.Union` (anyOf) hits.
export const LandingBlock = DiscriminatedUnion('kind', [
    HeaderBlock,
    HeroBlock,
    TextBlock,
    ImageBlock,
    ButtonBlock,
    FormBlock,
    DividerBlock,
    VideoBlock,
    PromoClaimBlock,
    SpacerBlock,
    LoyaltyCardBlock,
    RewardTierBlock,
    CountdownBlock,
    StampCardBlock,
    StateMessageBlock,
    PersonalizedReorderBlock,
    WelcomeBackBlock,
    ActivePromotionsBlock,
    ReferralInviteBlock,
    MemberActivityBlock,
])
export type LandingBlock = Static<typeof LandingBlock>
export type LandingHeaderBlock = Static<typeof HeaderBlock>
export type LandingHeaderNavLink = Static<typeof HeaderNavLink>
export type LandingHeroBlock = Static<typeof HeroBlock>
export type LandingTextBlock = Static<typeof TextBlock>
export type LandingImageBlock = Static<typeof ImageBlock>
export type LandingButtonBlock = Static<typeof ButtonBlock>
export type LandingFormBlock = Static<typeof FormBlock>
export type LandingDividerBlock = Static<typeof DividerBlock>
export type LandingVideoBlock = Static<typeof VideoBlock>
export type LandingSpacerBlock = Static<typeof SpacerBlock>
export type LandingPromoClaimBlock = Static<typeof PromoClaimBlock>
export type LandingLoyaltyCardBlock = Static<typeof LoyaltyCardBlock>
export type LandingRewardTierBlock = Static<typeof RewardTierBlock>
export type LandingCountdownBlock = Static<typeof CountdownBlock>
export type LandingStampCardBlock = Static<typeof StampCardBlock>
export type LandingStateMessageBlock = Static<typeof StateMessageBlock>
export type LandingPersonalizedReorderBlock = Static<typeof PersonalizedReorderBlock>
export type LandingWelcomeBackBlock = Static<typeof WelcomeBackBlock>
export type LandingActivePromotionsBlock = Static<typeof ActivePromotionsBlock>
export type LandingReferralInviteBlock = Static<typeof ReferralInviteBlock>
export type LandingMemberActivityBlock = Static<typeof MemberActivityBlock>

/**
 * Promo Claim — public flow entity. One row per (slug, phone-or-email)
 * tracking the SMS verification dance and the issued code. Anti-abuse
 * is enforced via unique indexes on phone+slug and email+slug.
 */
export enum PromoClaimStatus {
    /** Created — SMS code sent, waiting for the customer to enter it. */
    AWAITING_VERIFICATION = 'awaiting_verification',
    /** Customer entered the right code — issuedCode populated. */
    VERIFIED = 'verified',
    /** Code expired or 3 wrong attempts — claim is dead, customer must restart. */
    FAILED = 'failed',
}

export const PromoClaim = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    landingPageId: ApId,
    /** Block id within the landing page — multiple promo blocks per page someday. */
    blockId: Type.String(),
    phone: Type.String(),
    email: Type.String(),
    smsConsent: Type.Boolean(),
    /** Hashed SMS code (we never store plaintext). */
    smsCodeHash: Nullable(Type.String()),
    smsCodeExpiresAt: Nullable(Type.String()),
    smsAttempts: Type.Number(),
    smsVerified: Type.Boolean(),
    /** The discount code the customer was given. Resolved at verify time. */
    issuedCode: Nullable(Type.String()),
    issuedAt: Nullable(Type.String()),
    customerId: Nullable(ApId),
    status: Type.Enum(PromoClaimStatus),
    ip: Nullable(Type.String()),
    userAgent: Nullable(Type.String()),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type PromoClaim = Static<typeof PromoClaim>

/** Public flow — step 1: customer submits phone+email, we send SMS code. */
export const PromoClaimStartRequest = Type.Object({
    phone: Type.String({ minLength: 7, maxLength: 32 }),
    email: Type.String({ minLength: 5, maxLength: 320 }),
    smsConsent: Type.Boolean(),
    blockId: Type.String(),
})
export type PromoClaimStartRequest = Static<typeof PromoClaimStartRequest>

export const PromoClaimStartResponse = Type.Object({
    /** Opaque token returned to the client; must be sent back to verify. */
    claimToken: Type.String(),
    /** UI hint — operator-friendly message ("Code sent to +15551234567"). */
    message: Type.String(),
    /** When the code expires (ISO date). */
    expiresAt: Type.String(),
})
export type PromoClaimStartResponse = Static<typeof PromoClaimStartResponse>

/** Public flow — step 2: customer enters the SMS code. We verify + reveal. */
export const PromoClaimVerifyRequest = Type.Object({
    claimToken: Type.String(),
    smsCode: Type.String({ minLength: 4, maxLength: 12 }),
})
export type PromoClaimVerifyRequest = Static<typeof PromoClaimVerifyRequest>

export const PromoClaimVerifyResponse = Type.Object({
    code: Type.String(),
    revealMessage: Type.String(),
    successRedirectUrl: Nullable(Type.String()),
})
export type PromoClaimVerifyResponse = Static<typeof PromoClaimVerifyResponse>

/**
 * Brand kit for the page. Applied as CSS variables at the page root so every
 * block can reference theme-primary / theme-accent / theme-bg / theme-fg
 * without hardcoding colors. Keep optional for backwards compat with v1
 * pages that only had primaryColor + fontFamily.
 */
export const LandingTheme = Type.Object({
    primaryColor: Type.Optional(Type.String()),
    accentColor: Type.Optional(Type.String()),
    backgroundColor: Type.Optional(Type.String()),
    foregroundColor: Type.Optional(Type.String()),
    mutedColor: Type.Optional(Type.String()),
    /** Body font (Google Fonts family name or system font stack). */
    fontFamily: Type.Optional(Type.String()),
    /** Optional separate heading font. Falls back to fontFamily. */
    headingFontFamily: Type.Optional(Type.String()),
    /** URL of the brand logo — rendered top-left of the page if set. */
    logoUrl: Type.Optional(Nullable(Type.String())),
    /** Page-wide background style. */
    backgroundStyle: Type.Optional(Type.Union([
        Type.Literal('solid'),
        Type.Literal('gradient'),
        Type.Literal('image'),
        Type.Literal('pattern-dots'),
        Type.Literal('pattern-grid'),
    ])),
    /** Used when backgroundStyle='image'. */
    backgroundImageUrl: Type.Optional(Nullable(Type.String())),
    /** Border radius preset for buttons / cards (px). */
    radius: Type.Optional(Type.Number()),
})
export type LandingTheme = Static<typeof LandingTheme>

export const LandingPage = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    /** Optional location pin. Multi-location operators use this so a page
     *  can be tied to a specific store / branch / region — e.g.
     *  "Downtown oil-change promo" vs "Suburban location promo". Null on
     *  single-location tenants and on project-wide pages. */
    locationId: Nullable(ApId),
    slug: Type.String(),
    name: Type.String(),
    title: Type.String(),
    description: Nullable(Type.String()),
    blocks: Type.Array(LandingBlock),
    theme: Nullable(LandingTheme),
    published: Type.Boolean(),
    publishedAt: Nullable(Type.String()),
    viewCount: Type.Number(),
    submitCount: Type.Number(),
    metadata: Nullable(Type.Record(Type.String(), Type.Unknown())),
})
export type LandingPage = Static<typeof LandingPage>

export const CreateLandingPageRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 255 }),
    title: Type.String({ minLength: 1, maxLength: 255 }),
    slug: Type.Optional(Type.String({ minLength: 3, maxLength: 64, pattern: '^[a-zA-Z0-9_-]+$' })),
    description: Type.Optional(Type.String()),
    locationId: Type.Optional(Nullable(ApId)),
    blocks: Type.Optional(Type.Array(LandingBlock)),
    theme: Type.Optional(LandingTheme),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type CreateLandingPageRequest = Static<typeof CreateLandingPageRequest>

export const UpdateLandingPageRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    title: Type.Optional(Type.String({ minLength: 1, maxLength: 255 })),
    description: Type.Optional(Nullable(Type.String())),
    locationId: Type.Optional(Nullable(ApId)),
    blocks: Type.Optional(Type.Array(LandingBlock)),
    theme: Type.Optional(Nullable(LandingTheme)),
    published: Type.Optional(Type.Boolean()),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
})
export type UpdateLandingPageRequest = Static<typeof UpdateLandingPageRequest>

/** Public form submission — same shape as QR capture; server creates a Customer. */
export const LandingPageSubmitRequest = Type.Object({
    name: Type.Optional(Type.String({ maxLength: 255 })),
    phone: Type.Optional(Type.String({ maxLength: 32 })),
    email: Type.Optional(Type.String({ maxLength: 320 })),
    address: Type.Optional(Type.String({ maxLength: 500 })),
    notes: Type.Optional(Type.String({ maxLength: 2000 })),
    smsConsent: Type.Optional(Type.Boolean()),
})
export type LandingPageSubmitRequest = Static<typeof LandingPageSubmitRequest>
