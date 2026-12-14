import { Static, Type } from '@sinclair/typebox'
import { Nullable } from '../common/base-model'

/**
 * Coarse industry buckets used to tailor onboarding suggestions
 * (which playbooks to highlight, which integrations to surface first).
 * Intentionally narrow — we'd rather have 6 useful buckets than 60
 * over-specific ones that grandma stares at. `OTHER` is the escape
 * hatch when nothing fits.
 *
 * Adding a new value here is a 3-step:
 *   1. add the enum entry below
 *   2. add a label + icon in the wizard's industry-select component
 *   3. tag relevant ENGAGEMENT_RULE_PRESETS with it via `industries: []`
 */
export enum IndustryType {
    /** Restaurants, cafes, food trucks, bakeries. */
    RESTAURANT = 'restaurant',
    /** Brick-and-mortar retail — clothing, gifts, hardware, etc. */
    RETAIL = 'retail',
    /** Print shops, t-shirt decoration, signage, embroidery. */
    PRINT_DECORATION = 'print_decoration',
    /** Service businesses — salons, contractors, gyms, healthcare. */
    SERVICES = 'services',
    /** Online-only retailers + DTC brands. */
    ECOMMERCE = 'ecommerce',
    /** Marketing / digital / creative agencies. */
    AGENCY = 'agency',
    /** Catch-all when nothing else fits. */
    OTHER = 'other',
}

/**
 * Lightweight business profile captured during onboarding. Stored on
 * `project.metadata.businessProfile` (no dedicated table — JSONB on
 * the existing column). Drives playbook re-ranking in the onboarding
 * wizard + future Setup Assistant suggestions.
 *
 * Optional fields can be added incrementally (website URL → stack
 * auto-discovery in Phase 4; primary channel → connection-priority
 * sorting; etc.) without a migration.
 */
export const BusinessProfile = Type.Object({
    industry: Type.Enum(IndustryType),
    /** ISO timestamp the operator captured this. Used to decide whether
     *  to re-prompt after a significant time has passed. */
    capturedAt: Type.String(),
    /** Operator's primary website URL — drops in here for Phase 4
     *  website-stack auto-discovery (sniff for Shopify/Square/etc).
     *  Optional; the wizard skips the field when industry alone is
     *  picked. */
    websiteUrl: Nullable(Type.String({ maxLength: 2048 })),
})
export type BusinessProfile = Static<typeof BusinessProfile>

/**
 * Per-industry list of relevant playbook ids (matches preset.id in
 * engagement-rule-presets.ts). When the operator's industry matches,
 * these playbooks float to the top of the ready list. Other playbooks
 * still appear; this is a ranking hint, not a filter.
 *
 * Adding a new mapping is a 1-line change here. Keep the lists short
 * (3-5 ids) — too many "relevant" playbooks defeats the prioritization
 * signal.
 */
/**
 * Common storefront / CMS platforms we can detect from a homepage HTML
 * sniff and pre-suggest connections for. Detection is best-effort and
 * pattern-based — false positives are possible (e.g. someone embedding
 * a Shopify Buy Button on a Squarespace site would surface as both).
 * The UI treats each detection as a suggestion, not a directive.
 *
 * Order here = order shown to the operator when multiple stacks
 * are detected on the same site.
 */
export enum DetectedStack {
    SHOPIFY = 'shopify',
    WOOCOMMERCE = 'woocommerce',
    BIGCOMMERCE = 'bigcommerce',
    SQUARE_ONLINE = 'square_online',
    SQUARESPACE = 'squarespace',
    WIX = 'wix',
    WORDPRESS = 'wordpress',
}

export const WebsiteStackDetectionResult = Type.Object({
    /** The exact URL we hit (post-redirect-follow), so the operator can
     *  verify we sniffed the site they expected. */
    fetchedUrl: Nullable(Type.String()),
    /** Stacks we matched against the homepage HTML. Empty when the fetch
     *  failed or matched nothing. */
    detected: Type.Array(Type.Enum(DetectedStack)),
    /** Wall-clock when the sniff completed — used so the wizard can
     *  avoid re-sniffing on every dialog open. */
    sniffedAt: Type.String(),
    /** Operator-facing error message when fetch failed (timeout, 4xx,
     *  DNS, etc.). Null on success even when `detected` is empty. */
    error: Nullable(Type.String()),
})
export type WebsiteStackDetectionResult = Static<typeof WebsiteStackDetectionResult>

export const SniffWebsiteRequest = Type.Object({
    url: Type.String({ minLength: 4, maxLength: 2048 }),
})
export type SniffWebsiteRequest = Static<typeof SniffWebsiteRequest>

export const INDUSTRY_PLAYBOOK_AFFINITY: Record<IndustryType, string[]> = {
    [IndustryType.RESTAURANT]: [
        'birthday',
        'winback',
        'post-purchase-review',
        'vip-reactivation',
    ],
    [IndustryType.RETAIL]: [
        'winback',
        'post-purchase',
        'post-purchase-review',
        'abandoned-cart',
    ],
    [IndustryType.PRINT_DECORATION]: [
        'post-purchase-review',
        'post-purchase',
        'winback',
        'vip-reactivation',
    ],
    [IndustryType.SERVICES]: [
        'post-purchase-review',
        'birthday',
        'winback',
        'vip-reactivation',
    ],
    [IndustryType.ECOMMERCE]: [
        'abandoned-cart',
        'post-purchase',
        'post-purchase-review',
        'pre-emptive-winback',
    ],
    [IndustryType.AGENCY]: [
        'winback',
        'vip-reactivation',
        'pattern-break-winback',
    ],
    [IndustryType.OTHER]: [],
}
