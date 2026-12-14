import { apId } from '../common/id-generator'
import {
    type Clip,
    type ClipSource,
    type SocialVideoDocument,
    type Track,
} from './editor-document'
import { SocialAspectRatio } from './video'
import {
    BrandKitSnapshot,
    DEFAULT_BRAND_KIT_SNAPSHOT,
} from './editor-document'

/**
 * Editor template catalog — operator-facing starting points.
 *
 * Each template is a *seed* that produces a fresh
 * SocialVideoDocument with sensible text clips, a default duration,
 * and the project's brand kit applied. Operators edit from there:
 * change copy, drop in their own media, tweak animations.
 *
 * Templates are intentionally text-only — embedding media references
 * in shared seeds would require either bundled assets or external
 * URLs, neither of which fit the editor's "bring-your-own-media"
 * model. Operators upload their own clips on top.
 */

export type EditorTemplateMeta = {
    id: string
    label: string
    description: string
    aspectRatio: SocialAspectRatio
    durationSeconds: number
    /** Loose category for grouping in the picker. */
    category: 'Promo' | 'Story' | 'Showcase'
}

const TEMPLATES: EditorTemplateMeta[] = [
    {
        id: 'limited-time-offer',
        label: 'Limited Time Offer',
        description: 'Big headline + price + urgency line. 15s vertical.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 15,
        category: 'Promo',
    },
    {
        id: 'customer-testimonial',
        label: 'Customer Testimonial',
        description: 'Quote + customer name + business name.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 20,
        category: 'Story',
    },
    {
        id: 'product-showcase',
        label: 'Product Showcase',
        description: 'Square format. Product name + tagline + CTA.',
        aspectRatio: SocialAspectRatio.SQUARE_1_1,
        durationSeconds: 30,
        category: 'Showcase',
    },
    {
        id: 'before-after',
        label: 'Before & After',
        description: 'Two-stage reveal — before label, then after label.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 15,
        category: 'Showcase',
    },
    {
        id: 'employee-spotlight',
        label: 'Employee Spotlight',
        description: 'Square. Employee name + role + fun fact.',
        aspectRatio: SocialAspectRatio.SQUARE_1_1,
        durationSeconds: 20,
        category: 'Story',
    },
    {
        id: 'review-highlight',
        label: 'Review Highlight',
        description: 'Star rating + quote + reviewer name.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 18,
        category: 'Story',
    },
    {
        id: 'sales-launch',
        label: 'Sales Launch',
        description: 'Hype intro + product reveal + CTA. 30s vertical.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 30,
        category: 'Promo',
    },
    {
        id: 'menu-reveal',
        label: 'Menu Reveal',
        description: 'Three menu items, each with name + price.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 35,
        category: 'Showcase',
    },
    {
        id: 'real-estate-listing',
        label: 'Real Estate Listing',
        description: 'Address + bed/bath/sqft + price + agent.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 25,
        category: 'Showcase',
    },
    {
        id: 'restaurant-special',
        label: "Today's Special",
        description: 'Single dish reveal + price + tagline.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 15,
        category: 'Promo',
    },
    {
        id: 'fitness-transformation',
        label: 'Fitness Transformation',
        description: '3-stage before / progress / after with stats.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 20,
        category: 'Showcase',
    },
    {
        id: 'salon-service',
        label: 'Salon Service',
        description: 'Service name + price + book-now CTA.',
        aspectRatio: SocialAspectRatio.SQUARE_1_1,
        durationSeconds: 18,
        category: 'Showcase',
    },
    {
        id: 'open-house',
        label: 'Open House',
        description: 'Date + address + RSVP. Vertical 18s.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 18,
        category: 'Promo',
    },
    {
        id: 'stat-counter',
        label: 'Stat Counter',
        description: '3 punchy numbers — happy customers, years, locations.',
        aspectRatio: SocialAspectRatio.SQUARE_1_1,
        durationSeconds: 15,
        category: 'Showcase',
    },
    {
        id: 'service-launch',
        label: 'New Service Launch',
        description: 'Intro + 3 benefit bullets + book CTA.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 25,
        category: 'Promo',
    },
    {
        id: 'holiday-greeting',
        label: 'Holiday Greeting',
        description: 'Seasonal greeting + closing dates + thanks.',
        aspectRatio: SocialAspectRatio.SQUARE_1_1,
        durationSeconds: 12,
        category: 'Story',
    },
    // ─── Stock-video templates (RVE-inspired, SMB-targeted) ──────────
    // These compose Pexels stock footage with text overlays in the
    // pacing patterns common to social marketing reels: 4-scene
    // mood montage, word-rhythm cuts, hype intros, fast-cut style
    // drops. Operators swap the stock for their own clips via the
    // property panel.
    {
        id: 'mindful-moment',
        label: 'Mindful Moment',
        description: 'Calming 4-scene mood montage with a single anchor headline. Spa, salon, wellness.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 11,
        category: 'Story',
    },
    {
        id: 'local-fresh-fast',
        label: 'Local · Fresh · Fast',
        description: 'Word-per-cut rhythm — three scene cuts, one bold word per scene. Restaurant, cafe, food truck.',
        aspectRatio: SocialAspectRatio.LANDSCAPE_16_9,
        durationSeconds: 4,
        category: 'Promo',
    },
    {
        id: 'are-you-ready',
        label: 'Are You Ready?',
        description: 'Staggered text reveal over an action clip. Generic hype intro for any reveal or launch.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 3,
        category: 'Promo',
    },
    {
        id: 'style-drop',
        label: 'Style Drop',
        description: 'Fast-cut fashion-magazine pacing — many short cuts of one product/look. Fashion, retail, salon.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 4,
        category: 'Showcase',
    },
    {
        id: 'product-spotlight',
        label: 'Product Spotlight',
        description: 'Hero product image with sequential animated text reveals. Coffee shops, retail, e-commerce.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 7,
        category: 'Showcase',
    },
    {
        id: 'move-with-us',
        label: 'Move With Us',
        description: 'Two-scene action montage with a single anchor word. Gym, fitness, active brands.',
        aspectRatio: SocialAspectRatio.LANDSCAPE_16_9,
        durationSeconds: 12,
        category: 'Story',
    },
    // ─── Vertical-specific SMB templates ─────────────────────────────
    // These flesh out the catalog so an operator picking a template
    // sees one purpose-built for their business — coffee shop,
    // dentist, salon, real-estate office, gym. Each composes the
    // existing Pexels stock pool with vertical-specific copy + brand
    // kit colors.
    {
        id: 'home-listing-walkthrough',
        label: 'Home Listing Walkthrough',
        description: 'Property exterior cuts with address + price + agent CTA. Real estate listing.',
        aspectRatio: SocialAspectRatio.LANDSCAPE_16_9,
        durationSeconds: 12,
        category: 'Showcase',
    },
    {
        id: 'open-house-tonight',
        label: 'Open House Tonight',
        description: 'Urgent vertical promo — date / address / RSVP. Drives walk-throughs.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 8,
        category: 'Promo',
    },
    {
        id: 'restaurant-table-tonight',
        label: 'Tables Available Tonight',
        description: 'Dining ambiance + reserve CTA. Restaurants, bistros, neighborhood spots.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 8,
        category: 'Promo',
    },
    {
        id: 'fashion-arrival',
        label: 'Fashion Arrival',
        description: 'Runway-feel fast-cut intro for new collection drops. Boutiques, retail.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 6,
        category: 'Showcase',
    },
    {
        id: 'gym-no-excuses',
        label: 'No Excuses',
        description: 'Action workout cuts with one-word anchor + book-now CTA. Gym, fitness.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 8,
        category: 'Promo',
    },
    {
        id: 'salon-glow-up',
        label: 'Glow Up',
        description: 'Calming close-up cuts with service tagline + book CTA. Salon, spa, beauty.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 7,
        category: 'Showcase',
    },
    {
        id: 'cafe-morning-pour',
        label: 'Morning Pour',
        description: 'Square coffee-shop morning vibe with menu callout. Cafés, coffee shops.',
        aspectRatio: SocialAspectRatio.SQUARE_1_1,
        durationSeconds: 6,
        category: 'Story',
    },
    {
        id: 'services-quick-pitch',
        label: 'Local Pro Pitch',
        description: 'Three-bullet service rundown over a clean intro clip. HVAC, dentist, auto, repair.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 9,
        category: 'Promo',
    },
    {
        id: 'match-night',
        label: 'Match Night',
        description: 'Action-cut hype for an upcoming game or league night. Sports clubs, leagues.',
        aspectRatio: SocialAspectRatio.PORTRAIT_9_16,
        durationSeconds: 6,
        category: 'Promo',
    },
    {
        id: 'auto-detail-shine',
        label: 'Auto Shine',
        description: 'Before/after style landscape cut with package + price. Auto detail, car wash.',
        aspectRatio: SocialAspectRatio.LANDSCAPE_16_9,
        durationSeconds: 8,
        category: 'Showcase',
    },
]

export function listEditorTemplates(): EditorTemplateMeta[] {
    return TEMPLATES
}

/**
 * Build a fresh document for the given template id, seeded with the
 * project's brand kit (colors + fonts) so operators land on a
 * brand-consistent starting point.
 */
export function buildDocumentFromTemplate(params: {
    templateId: string
    brandKit: BrandKitSnapshot
    fps?: 30 | 60
}): SocialVideoDocument {
    const meta = TEMPLATES.find((t) => t.id === params.templateId)
    if (!meta) {
        throw new Error(`Unknown editor template id: ${params.templateId}`)
    }
    const fps = params.fps ?? 30
    const durationFrames = meta.durationSeconds * fps
    const tracks = TEMPLATE_TRACK_BUILDERS[meta.id]({
        fps,
        durationFrames,
        brandKit: params.brandKit,
    })

    return {
        schemaVersion: 1,
        composition: {
            aspectRatio: meta.aspectRatio,
            fps,
            durationFrames,
            backgroundColor: '#000000',
        },
        tracks,
        brandKit: {
            enabled: true,
            snapshot: params.brandKit,
        },
        templateLineage: {
            templateId: meta.id,
            appliedAt: new Date().toISOString(),
        },
    }
}

// ─── Per-template clip builders ────────────────────────────────────

type BuilderArgs = {
    fps: number
    durationFrames: number
    brandKit: BrandKitSnapshot
}

function track(label: string, index: number, clips: Clip[]): Track {
    return {
        id: apId(),
        index,
        label,
        muted: false,
        locked: false,
        clips,
    }
}

function textClip(params: {
    startFrame: number
    durationFrames: number
    content: string
    fontSize: number
    color: string
    fontWeight?: number
    backgroundColor?: string | null
    layout: { x: number, y: number, width: number, height: number }
    enter?: 'fade' | 'slide-up' | 'slide-down' | 'scale-pop'
    exit?: 'fade' | 'slide-up' | 'fade-blur'
    fontFamily?: string
}): Clip {
    return {
        id: apId(),
        startFrame: params.startFrame,
        durationFrames: params.durationFrames,
        source: {
            kind: 'text',
            content: params.content,
            styles: {
                fontFamily: params.fontFamily ?? 'Inter',
                fontWeight: params.fontWeight ?? 700,
                fontSize: params.fontSize,
                color: params.color,
                textAlign: 'center',
                backgroundColor: params.backgroundColor ?? null,
                textShadow: '0 2px 8px rgba(0,0,0,0.4)',
            } as Extract<ClipSource, { kind: 'text' }>['styles'],
        },
        layout: {
            x: params.layout.x,
            y: params.layout.y,
            width: params.layout.width,
            height: params.layout.height,
            rotation: 0,
            opacity: 1,
        },
        animation: {
            enter: params.enter ?? 'fade',
            exit: params.exit ?? 'fade',
        },
    }
}

/**
 * Build a video clip. Used by the multi-clip "rich" templates that
 * compose stock footage with text overlays. Stock URLs are free
 * Pexels mp4s — same library the editor's Stock tab pulls from.
 */
function videoClip(params: {
    startFrame: number
    durationFrames: number
    src: string
    layout?: { x: number, y: number, width: number, height: number }
    enter?: 'fade' | 'slide-up' | 'slide-down' | 'scale-pop'
    exit?: 'fade' | 'slide-up' | 'fade-blur'
    volume?: number
}): Clip {
    const layout = params.layout ?? { x: 0, y: 0, width: 100, height: 100 }
    return {
        id: apId(),
        startFrame: params.startFrame,
        durationFrames: params.durationFrames,
        source: {
            kind: 'video',
            assetRef: params.src,
            trimInFrames: 0,
            trimOutFrames: params.durationFrames,
            volume: params.volume ?? 0,  // muted by default — text-overlay templates use an audio track separately
        },
        layout: {
            x: layout.x,
            y: layout.y,
            width: layout.width,
            height: layout.height,
            rotation: 0,
            opacity: 1,
        },
        animation: {
            enter: params.enter ?? 'fade',
            exit: params.exit ?? 'fade',
        },
    }
}

const TEMPLATE_TRACK_BUILDERS: Record<
    string,
    (args: BuilderArgs) => Track[]
> = {
    'limited-time-offer': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 3 * fps,
                content: 'LIMITED TIME',
                fontSize: 6,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 10, y: 18, width: 80, height: 8 },
                enter: 'slide-down',
                exit: 'fade',
            }),
            textClip({
                startFrame: 3 * fps,
                durationFrames: 7 * fps,
                content: '50% OFF',
                fontSize: 18,
                fontWeight: 800,
                color: brandKit.primaryColor,
                layout: { x: 10, y: 30, width: 80, height: 30 },
                enter: 'scale-pop',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 10 * fps,
                durationFrames: durationFrames - 10 * fps,
                content: 'Today only · use code SAVE50',
                fontSize: 4,
                fontWeight: 500,
                color: '#FFFFFF',
                layout: { x: 10, y: 70, width: 80, height: 8 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'customer-testimonial': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: durationFrames - 2 * fps,
                content: '"Best meal we\'ve had all year. Cannot recommend it enough."',
                fontSize: 4.5,
                fontWeight: 500,
                color: '#FFFFFF',
                layout: { x: 10, y: 30, width: 80, height: 35 },
                enter: 'fade',
                exit: 'fade',
            }),
            textClip({
                startFrame: 4 * fps,
                durationFrames: durationFrames - 4 * fps,
                content: '— Jamie · Patron of 5 years',
                fontSize: 3,
                fontWeight: 400,
                color: brandKit.accentColor,
                layout: { x: 10, y: 70, width: 80, height: 6 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'product-showcase': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 4 * fps,
                content: 'NEW ARRIVAL',
                fontSize: 3.5,
                fontWeight: 800,
                color: brandKit.primaryColor,
                backgroundColor: '#FFFFFF',
                layout: { x: 30, y: 8, width: 40, height: 7 },
                enter: 'scale-pop',
                exit: 'fade',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: 12 * fps,
                content: 'Product Name Here',
                fontSize: 8,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 35, width: 90, height: 14 },
                enter: 'slide-up',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 4 * fps,
                durationFrames: 10 * fps,
                content: 'Add a punchy one-liner here',
                fontSize: 4,
                fontWeight: 400,
                color: '#FFFFFF',
                layout: { x: 5, y: 52, width: 90, height: 8 },
                enter: 'fade',
                exit: 'fade',
            }),
            textClip({
                startFrame: 18 * fps,
                durationFrames: durationFrames - 18 * fps,
                content: 'SHOP NOW →',
                fontSize: 5,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 25, y: 80, width: 50, height: 8 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'before-after': ({ fps, durationFrames, brandKit }) => {
        const half = Math.floor(durationFrames / 2)
        return [
            track('Text', 1, [
                textClip({
                    startFrame: 0,
                    durationFrames: half,
                    content: 'BEFORE',
                    fontSize: 10,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.secondaryColor,
                    layout: { x: 30, y: 80, width: 40, height: 10 },
                    enter: 'slide-up',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: half,
                    durationFrames: durationFrames - half,
                    content: 'AFTER',
                    fontSize: 10,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.accentColor,
                    layout: { x: 30, y: 80, width: 40, height: 10 },
                    enter: 'scale-pop',
                }),
            ]),
        ]
    },
    'employee-spotlight': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 4 * fps,
                content: 'MEET THE TEAM',
                fontSize: 3,
                fontWeight: 700,
                color: brandKit.accentColor,
                layout: { x: 25, y: 8, width: 50, height: 6 },
                enter: 'fade',
                exit: 'fade',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: durationFrames - 2 * fps,
                content: 'Alex',
                fontSize: 12,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 38, width: 90, height: 18 },
                enter: 'scale-pop',
                exit: 'fade',
            }),
            textClip({
                startFrame: 5 * fps,
                durationFrames: durationFrames - 5 * fps,
                content: 'Lead Pizzaiolo · 7 years',
                fontSize: 4,
                fontWeight: 500,
                color: '#FFFFFF',
                layout: { x: 5, y: 60, width: 90, height: 7 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'review-highlight': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 3 * fps,
                content: '★★★★★',
                fontSize: 8,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 10, y: 22, width: 80, height: 12 },
                enter: 'scale-pop',
                exit: 'fade',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: durationFrames - 2 * fps,
                content: '"They went above and beyond. Service was incredible."',
                fontSize: 4.5,
                fontWeight: 500,
                color: '#FFFFFF',
                layout: { x: 10, y: 38, width: 80, height: 30 },
                enter: 'fade',
            }),
            textClip({
                startFrame: 6 * fps,
                durationFrames: durationFrames - 6 * fps,
                content: '— Casey · Yelp',
                fontSize: 3.5,
                fontWeight: 400,
                color: brandKit.accentColor,
                layout: { x: 10, y: 75, width: 80, height: 6 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'sales-launch': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 3 * fps,
                content: 'COMING SOON',
                fontSize: 6,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 10, y: 30, width: 80, height: 10 },
                enter: 'scale-pop',
                exit: 'fade',
            }),
            textClip({
                startFrame: 4 * fps,
                durationFrames: 8 * fps,
                content: 'Our biggest sale of the year.',
                fontSize: 5,
                fontWeight: 600,
                color: '#FFFFFF',
                layout: { x: 10, y: 35, width: 80, height: 12 },
                enter: 'slide-up',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 14 * fps,
                durationFrames: durationFrames - 14 * fps,
                content: 'GET 30% OFF SITEWIDE',
                fontSize: 9,
                fontWeight: 800,
                color: brandKit.primaryColor,
                backgroundColor: '#FFFFFF',
                layout: { x: 5, y: 38, width: 90, height: 18 },
                enter: 'scale-pop',
            }),
            textClip({
                startFrame: 22 * fps,
                durationFrames: durationFrames - 22 * fps,
                content: 'Friday at midnight',
                fontSize: 4,
                fontWeight: 500,
                color: '#FFFFFF',
                layout: { x: 10, y: 65, width: 80, height: 7 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'menu-reveal': ({ fps, durationFrames, brandKit }) => {
        const slot = Math.floor((durationFrames - 5 * fps) / 3)
        return [
            track('Text', 1, [
                textClip({
                    startFrame: 0,
                    durationFrames: 4 * fps,
                    content: 'TODAY\'S SPECIALS',
                    fontSize: 5,
                    fontWeight: 800,
                    color: brandKit.accentColor,
                    layout: { x: 10, y: 12, width: 80, height: 8 },
                    enter: 'fade',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: 3 * fps,
                    durationFrames: slot,
                    content: 'Margherita · $12',
                    fontSize: 6,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    layout: { x: 10, y: 30, width: 80, height: 10 },
                    enter: 'slide-up',
                    exit: 'slide-up',
                }),
                textClip({
                    startFrame: 3 * fps + slot,
                    durationFrames: slot,
                    content: 'Pepperoni · $14',
                    fontSize: 6,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    layout: { x: 10, y: 45, width: 80, height: 10 },
                    enter: 'slide-up',
                    exit: 'slide-up',
                }),
                textClip({
                    startFrame: 3 * fps + slot * 2,
                    durationFrames: slot,
                    content: 'Truffle Mushroom · $16',
                    fontSize: 6,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    layout: { x: 10, y: 60, width: 80, height: 10 },
                    enter: 'slide-up',
                    exit: 'slide-up',
                }),
            ]),
        ]
    },
    'real-estate-listing': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 3 * fps,
                content: 'JUST LISTED',
                fontSize: 5,
                fontWeight: 800,
                color: brandKit.accentColor,
                backgroundColor: '#FFFFFF',
                layout: { x: 25, y: 10, width: 50, height: 7 },
                enter: 'scale-pop',
                exit: 'fade',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: durationFrames - 2 * fps,
                content: '123 Main Street',
                fontSize: 7,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 28, width: 90, height: 10 },
                enter: 'slide-up',
            }),
            textClip({
                startFrame: 4 * fps,
                durationFrames: durationFrames - 4 * fps,
                content: '4 BR · 3 BA · 2,400 sqft',
                fontSize: 4,
                fontWeight: 500,
                color: '#FFFFFF',
                layout: { x: 5, y: 42, width: 90, height: 6 },
                enter: 'fade',
            }),
            textClip({
                startFrame: 6 * fps,
                durationFrames: durationFrames - 6 * fps,
                content: '$649,000',
                fontSize: 12,
                fontWeight: 800,
                color: brandKit.primaryColor,
                layout: { x: 5, y: 55, width: 90, height: 14 },
                enter: 'scale-pop',
            }),
            textClip({
                startFrame: 18 * fps,
                durationFrames: durationFrames - 18 * fps,
                content: 'Tour today · (555) 555-1234',
                fontSize: 4,
                fontWeight: 600,
                color: brandKit.accentColor,
                layout: { x: 5, y: 82, width: 90, height: 7 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'restaurant-special': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 3 * fps,
                content: 'TODAY ONLY',
                fontSize: 5,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 20, y: 12, width: 60, height: 7 },
                enter: 'slide-down',
                exit: 'fade',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: durationFrames - 2 * fps,
                content: 'Truffle Risotto',
                fontSize: 9,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 30, width: 90, height: 14 },
                enter: 'scale-pop',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 4 * fps,
                durationFrames: durationFrames - 4 * fps,
                content: 'Hand-foraged. Slow-cooked.',
                fontSize: 3.5,
                fontWeight: 400,
                color: '#FFFFFF',
                layout: { x: 5, y: 48, width: 90, height: 6 },
                enter: 'fade',
            }),
            textClip({
                startFrame: 6 * fps,
                durationFrames: durationFrames - 6 * fps,
                content: '$28',
                fontSize: 16,
                fontWeight: 800,
                color: brandKit.primaryColor,
                layout: { x: 30, y: 60, width: 40, height: 18 },
                enter: 'scale-pop',
            }),
            textClip({
                startFrame: 10 * fps,
                durationFrames: durationFrames - 10 * fps,
                content: 'Reserve · link in bio',
                fontSize: 3.5,
                fontWeight: 600,
                color: brandKit.accentColor,
                layout: { x: 10, y: 86, width: 80, height: 6 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'fitness-transformation': ({ fps, durationFrames, brandKit }) => {
        const third = Math.floor(durationFrames / 3)
        return [
            track('Text', 1, [
                textClip({
                    startFrame: 0,
                    durationFrames: third,
                    content: 'WEEK 1',
                    fontSize: 5,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.secondaryColor,
                    layout: { x: 30, y: 12, width: 40, height: 8 },
                    enter: 'slide-down',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: 2 * fps,
                    durationFrames: third - 2 * fps,
                    content: 'Day 1',
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    layout: { x: 10, y: 78, width: 80, height: 14 },
                    enter: 'fade',
                    exit: 'fade-blur',
                }),
                textClip({
                    startFrame: third,
                    durationFrames: third,
                    content: 'WEEK 6',
                    fontSize: 5,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.primaryColor,
                    layout: { x: 30, y: 12, width: 40, height: 8 },
                    enter: 'scale-pop',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: third + 2 * fps,
                    durationFrames: third - 2 * fps,
                    content: '−18 lbs',
                    fontSize: 14,
                    fontWeight: 800,
                    color: brandKit.primaryColor,
                    layout: { x: 10, y: 78, width: 80, height: 16 },
                    enter: 'scale-pop',
                    exit: 'fade-blur',
                }),
                textClip({
                    startFrame: third * 2,
                    durationFrames: third,
                    content: 'WEEK 12',
                    fontSize: 5,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.accentColor,
                    layout: { x: 30, y: 12, width: 40, height: 8 },
                    enter: 'scale-pop',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: third * 2 + 2 * fps,
                    durationFrames: durationFrames - (third * 2 + 2 * fps),
                    content: 'NEW PR',
                    fontSize: 16,
                    fontWeight: 800,
                    color: brandKit.accentColor,
                    layout: { x: 10, y: 75, width: 80, height: 18 },
                    enter: 'scale-pop',
                }),
            ]),
        ]
    },
    'salon-service': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 3 * fps,
                content: 'NEW SERVICE',
                fontSize: 4,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 30, y: 10, width: 40, height: 6 },
                enter: 'fade',
                exit: 'fade',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: durationFrames - 2 * fps,
                content: 'Balayage',
                fontSize: 11,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 30, width: 90, height: 16 },
                enter: 'scale-pop',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 4 * fps,
                durationFrames: durationFrames - 4 * fps,
                content: 'Custom-painted highlights',
                fontSize: 3.5,
                fontWeight: 400,
                color: '#FFFFFF',
                layout: { x: 5, y: 50, width: 90, height: 6 },
                enter: 'fade',
            }),
            textClip({
                startFrame: 6 * fps,
                durationFrames: durationFrames - 6 * fps,
                content: 'From $185',
                fontSize: 6,
                fontWeight: 700,
                color: brandKit.primaryColor,
                layout: { x: 25, y: 60, width: 50, height: 9 },
                enter: 'slide-up',
            }),
            textClip({
                startFrame: 12 * fps,
                durationFrames: durationFrames - 12 * fps,
                content: 'BOOK NOW',
                fontSize: 5,
                fontWeight: 800,
                color: '#FFFFFF',
                backgroundColor: brandKit.accentColor,
                layout: { x: 30, y: 80, width: 40, height: 9 },
                enter: 'scale-pop',
            }),
        ]),
    ],
    'open-house': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 3 * fps,
                content: 'OPEN HOUSE',
                fontSize: 7,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 5, y: 14, width: 90, height: 10 },
                enter: 'slide-down',
                exit: 'fade',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: durationFrames - 2 * fps,
                content: 'Sat Oct 12 · 1–4 PM',
                fontSize: 6,
                fontWeight: 700,
                color: '#FFFFFF',
                layout: { x: 5, y: 32, width: 90, height: 9 },
                enter: 'slide-up',
            }),
            textClip({
                startFrame: 4 * fps,
                durationFrames: durationFrames - 4 * fps,
                content: '123 Main Street',
                fontSize: 8,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 48, width: 90, height: 12 },
                enter: 'scale-pop',
            }),
            textClip({
                startFrame: 6 * fps,
                durationFrames: durationFrames - 6 * fps,
                content: 'Hosted by Jamie · (555) 555-1234',
                fontSize: 3.5,
                fontWeight: 500,
                color: brandKit.accentColor,
                layout: { x: 5, y: 78, width: 90, height: 7 },
                enter: 'slide-up',
            }),
        ]),
    ],
    'stat-counter': ({ fps, durationFrames, brandKit }) => {
        const third = Math.floor(durationFrames / 3)
        return [
            track('Text', 1, [
                textClip({
                    startFrame: 0,
                    durationFrames: third,
                    content: '500+',
                    fontSize: 18,
                    fontWeight: 800,
                    color: brandKit.primaryColor,
                    layout: { x: 5, y: 30, width: 90, height: 25 },
                    enter: 'scale-pop',
                    exit: 'fade-blur',
                }),
                textClip({
                    startFrame: fps,
                    durationFrames: third - fps,
                    content: 'happy customers',
                    fontSize: 4,
                    fontWeight: 500,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 60, width: 90, height: 7 },
                    enter: 'fade',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: third,
                    durationFrames: third,
                    content: '12',
                    fontSize: 18,
                    fontWeight: 800,
                    color: brandKit.accentColor,
                    layout: { x: 5, y: 30, width: 90, height: 25 },
                    enter: 'scale-pop',
                    exit: 'fade-blur',
                }),
                textClip({
                    startFrame: third + fps,
                    durationFrames: third - fps,
                    content: 'years in business',
                    fontSize: 4,
                    fontWeight: 500,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 60, width: 90, height: 7 },
                    enter: 'fade',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: third * 2,
                    durationFrames: durationFrames - third * 2,
                    content: '3',
                    fontSize: 18,
                    fontWeight: 800,
                    color: brandKit.primaryColor,
                    layout: { x: 5, y: 30, width: 90, height: 25 },
                    enter: 'scale-pop',
                }),
                textClip({
                    startFrame: third * 2 + fps,
                    durationFrames: durationFrames - (third * 2 + fps),
                    content: 'locations · and counting',
                    fontSize: 4,
                    fontWeight: 500,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 60, width: 90, height: 7 },
                    enter: 'fade',
                }),
            ]),
        ]
    },
    'service-launch': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: 4 * fps,
                content: 'INTRODUCING',
                fontSize: 4,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 25, y: 10, width: 50, height: 6 },
                enter: 'fade',
                exit: 'fade',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: 6 * fps,
                content: 'Same-Day Delivery',
                fontSize: 9,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 22, width: 90, height: 14 },
                enter: 'slide-up',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 8 * fps,
                durationFrames: 5 * fps,
                content: '✓  Order by 2 PM',
                fontSize: 5,
                fontWeight: 600,
                color: '#FFFFFF',
                layout: { x: 10, y: 35, width: 80, height: 8 },
                enter: 'slide-up',
                exit: 'fade',
            }),
            textClip({
                startFrame: 12 * fps,
                durationFrames: 5 * fps,
                content: '✓  Free over $50',
                fontSize: 5,
                fontWeight: 600,
                color: '#FFFFFF',
                layout: { x: 10, y: 47, width: 80, height: 8 },
                enter: 'slide-up',
                exit: 'fade',
            }),
            textClip({
                startFrame: 16 * fps,
                durationFrames: 5 * fps,
                content: '✓  Tracked end-to-end',
                fontSize: 5,
                fontWeight: 600,
                color: '#FFFFFF',
                layout: { x: 10, y: 59, width: 80, height: 8 },
                enter: 'slide-up',
                exit: 'fade',
            }),
            textClip({
                startFrame: 20 * fps,
                durationFrames: durationFrames - 20 * fps,
                content: 'ORDER NOW',
                fontSize: 6,
                fontWeight: 800,
                color: '#FFFFFF',
                backgroundColor: brandKit.primaryColor,
                layout: { x: 22, y: 78, width: 56, height: 11 },
                enter: 'scale-pop',
            }),
        ]),
    ],
    'holiday-greeting': ({ fps, durationFrames, brandKit }) => [
        track('Text', 1, [
            textClip({
                startFrame: 0,
                durationFrames: durationFrames - fps,
                content: 'Happy Holidays',
                fontSize: 9,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 5, y: 25, width: 90, height: 18 },
                enter: 'fade',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 2 * fps,
                durationFrames: durationFrames - 2 * fps,
                content: 'from all of us',
                fontSize: 4,
                fontWeight: 400,
                color: '#FFFFFF',
                layout: { x: 5, y: 48, width: 90, height: 7 },
                enter: 'slide-up',
            }),
            textClip({
                startFrame: 4 * fps,
                durationFrames: durationFrames - 4 * fps,
                content: 'Closed Dec 24–26 · Reopen Dec 27',
                fontSize: 3.5,
                fontWeight: 500,
                color: brandKit.accentColor,
                layout: { x: 5, y: 78, width: 90, height: 7 },
                enter: 'fade',
            }),
        ]),
    ],
    // 4-scene mood montage. ~2.7s per scene at 11s total. Single
    // text overlay spans the whole composition. Operators swap stock
    // for their own footage by selecting the clip and uploading.
    'mindful-moment': ({ fps, durationFrames, brandKit }) => {
        const sceneFrames = Math.floor(durationFrames / 4)
        return [
            track('Video', 1, [
                videoClip({
                    startFrame: 0,
                    durationFrames: sceneFrames,
                    src: 'https://videos.pexels.com/video-files/31515004/13434969_360_640_60fps.mp4',
                }),
                videoClip({
                    startFrame: sceneFrames,
                    durationFrames: sceneFrames,
                    src: 'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
                }),
                videoClip({
                    startFrame: sceneFrames * 2,
                    durationFrames: sceneFrames,
                    src: 'https://videos.pexels.com/video-files/31508697/13432546_360_640_60fps.mp4',
                }),
                videoClip({
                    startFrame: sceneFrames * 3,
                    durationFrames: durationFrames - sceneFrames * 3,
                    src: 'https://videos.pexels.com/video-files/31515004/13434969_360_640_60fps.mp4',
                }),
            ]),
            track('Text', 2, [
                textClip({
                    startFrame: 0,
                    durationFrames,
                    content: 'Time to UNWIND',
                    fontSize: 7,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 42, width: 90, height: 16 },
                    enter: 'fade',
                    exit: 'fade',
                }),
            ]),
        ]
    },
    // Word-per-cut rhythm: 3 scene cuts, one big word per scene.
    // Pacing matches the "[VIDEO] [WORD] / [VIDEO] [WORD] / ..." rhythm
    // common in food + lifestyle reels.
    'local-fresh-fast': ({ fps, durationFrames, brandKit }) => {
        const segmentFrames = Math.floor(durationFrames / 3)
        return [
            track('Video', 1, [
                videoClip({
                    startFrame: 0,
                    durationFrames: segmentFrames,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                    exit: 'fade-blur',
                }),
                videoClip({
                    startFrame: segmentFrames,
                    durationFrames: segmentFrames,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                    exit: 'fade-blur',
                }),
                videoClip({
                    startFrame: segmentFrames * 2,
                    durationFrames: durationFrames - segmentFrames * 2,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                    exit: 'fade',
                }),
            ]),
            track('Text', 2, [
                textClip({
                    startFrame: Math.floor(fps / 4),
                    durationFrames: segmentFrames,
                    content: 'LOCAL',
                    fontSize: 14,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 38, width: 90, height: 24 },
                    enter: 'scale-pop',
                    exit: 'fade-blur',
                }),
                textClip({
                    startFrame: segmentFrames + Math.floor(fps / 4),
                    durationFrames: segmentFrames,
                    content: 'FRESH',
                    fontSize: 14,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 38, width: 90, height: 24 },
                    enter: 'scale-pop',
                    exit: 'fade-blur',
                }),
                textClip({
                    startFrame: segmentFrames * 2 + Math.floor(fps / 4),
                    durationFrames: durationFrames - segmentFrames * 2 - Math.floor(fps / 4),
                    content: 'FAST',
                    fontSize: 14,
                    fontWeight: 800,
                    color: brandKit.accentColor,
                    layout: { x: 5, y: 38, width: 90, height: 24 },
                    enter: 'scale-pop',
                }),
            ]),
        ]
    },
    // 3-second hype intro. One looping action clip, three staggered
    // text reveals (ARE / YOU / READY?) timed for tension build.
    'are-you-ready': ({ fps, durationFrames, brandKit }) => [
        track('Video', 1, [
            videoClip({
                startFrame: 0,
                durationFrames,
                src: 'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
            }),
        ]),
        track('Text', 2, [
            textClip({
                startFrame: Math.floor(fps * 0.25),
                durationFrames: durationFrames - Math.floor(fps * 0.25),
                content: 'ARE',
                fontSize: 14,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 10, y: 25, width: 80, height: 16 },
                enter: 'scale-pop',
                exit: 'fade',
            }),
            textClip({
                startFrame: Math.floor(fps * 0.5),
                durationFrames: durationFrames - Math.floor(fps * 0.5),
                content: 'YOU',
                fontSize: 14,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 10, y: 42, width: 80, height: 16 },
                enter: 'scale-pop',
                exit: 'fade',
            }),
            textClip({
                startFrame: Math.floor(fps * 0.75),
                durationFrames: durationFrames - Math.floor(fps * 0.75),
                content: 'READY?',
                fontSize: 14,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 10, y: 60, width: 80, height: 16 },
                enter: 'scale-pop',
                exit: 'fade-blur',
            }),
        ]),
    ],
    // Fast-cut style drop — 6 quick cuts of one looping clip with
    // a centered headline. Common in fashion / cosmetics / new-arrival
    // reels where the rhythm is the message.
    'style-drop': ({ fps, durationFrames, brandKit }) => {
        const cuts = 6
        const cutFrames = Math.floor(durationFrames / cuts)
        const stockSrc = 'https://videos.pexels.com/video-files/31508697/13432546_360_640_60fps.mp4'
        return [
            track('Video', 1, Array.from({ length: cuts }).map((_, i) =>
                videoClip({
                    startFrame: i * cutFrames,
                    durationFrames: i === cuts - 1 ? durationFrames - i * cutFrames : cutFrames,
                    src: stockSrc,
                    enter: i % 2 === 0 ? 'scale-pop' : 'slide-up',
                    exit: 'fade',
                }),
            )),
            track('Text', 2, [
                textClip({
                    startFrame: 0,
                    durationFrames,
                    content: 'NEW DROP',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.accentColor,
                    layout: { x: 15, y: 75, width: 70, height: 12 },
                    enter: 'slide-up',
                    exit: 'fade',
                }),
            ]),
        ]
    },
    // Hero image (or operator-uploaded photo) with sequential text
    // reveals — same rhythm as RVE's "Hand Template" but rebuilt for
    // a coffee-shop / neighborhood-retail use case.
    'product-spotlight': ({ fps, durationFrames, brandKit }) => [
        track('Image', 1, [
            {
                id: apId(),
                startFrame: 0,
                durationFrames,
                source: {
                    kind: 'image',
                    assetRef: 'https://images.pexels.com/photos/255527/pexels-photo-255527.jpeg?auto=compress&cs=tinysrgb&w=720',
                    objectFit: 'cover',
                },
                layout: { x: 0, y: 0, width: 100, height: 100, rotation: 0, opacity: 1 },
                animation: { enter: 'fade', exit: 'fade' },
            },
        ]),
        track('Text', 2, [
            textClip({
                startFrame: Math.floor(fps * 0.5),
                durationFrames: 2 * fps,
                content: 'HAND',
                fontSize: 11,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 10, y: 30, width: 80, height: 14 },
                enter: 'slide-up',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 2 * fps + Math.floor(fps * 0.5),
                durationFrames: 2 * fps,
                content: 'CRAFTED',
                fontSize: 11,
                fontWeight: 800,
                color: brandKit.accentColor,
                layout: { x: 10, y: 30, width: 80, height: 14 },
                enter: 'slide-up',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: 4 * fps + Math.floor(fps * 0.5),
                durationFrames: durationFrames - (4 * fps + Math.floor(fps * 0.5)),
                content: 'For You',
                fontSize: 8,
                fontWeight: 500,
                color: '#FFFFFF',
                layout: { x: 10, y: 50, width: 80, height: 12 },
                enter: 'fade',
            }),
        ]),
    ],
    // Two-scene action montage with a single anchor word. Match
    // RVE's "Sport" template's pacing (88f intro + 263f main scene).
    'move-with-us': ({ fps, durationFrames, brandKit }) => {
        const introFrames = Math.floor(durationFrames * 0.25)
        return [
            track('Video', 1, [
                videoClip({
                    startFrame: 0,
                    durationFrames: introFrames,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                    exit: 'fade-blur',
                }),
                videoClip({
                    startFrame: introFrames,
                    durationFrames: durationFrames - introFrames,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                    exit: 'fade',
                }),
            ]),
            track('Text', 2, [
                textClip({
                    startFrame: Math.floor(fps * 0.25),
                    durationFrames: durationFrames - Math.floor(fps * 0.25),
                    content: 'BUILD.',
                    fontSize: 14,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 70, width: 90, height: 18 },
                    enter: 'slide-up',
                    exit: 'fade',
                }),
            ]),
        ]
    },
    // ─── Vertical-specific builders ─────────────────────────────────
    'home-listing-walkthrough': ({ fps, durationFrames, brandKit }) => {
        const sceneFrames = Math.floor(durationFrames / 3)
        return [
            track('Video', 1, [
                videoClip({
                    startFrame: 0,
                    durationFrames: sceneFrames,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                }),
                videoClip({
                    startFrame: sceneFrames,
                    durationFrames: sceneFrames,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                }),
                videoClip({
                    startFrame: sceneFrames * 2,
                    durationFrames: durationFrames - sceneFrames * 2,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                }),
            ]),
            track('Text', 2, [
                textClip({
                    startFrame: 0,
                    durationFrames: sceneFrames,
                    content: '142 Maple Ave',
                    fontSize: 6,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 78, width: 60, height: 10 },
                    enter: 'slide-up',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: sceneFrames,
                    durationFrames: sceneFrames,
                    content: '4 bd · 3 ba · 2,800 sqft',
                    fontSize: 5,
                    fontWeight: 600,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 82, width: 60, height: 8 },
                    enter: 'slide-up',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: sceneFrames * 2,
                    durationFrames: durationFrames - sceneFrames * 2,
                    content: 'Tour today · Call 555-0142',
                    fontSize: 5,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.primaryColor,
                    layout: { x: 5, y: 80, width: 90, height: 12 },
                    enter: 'scale-pop',
                }),
            ]),
        ]
    },
    'open-house-tonight': ({ fps, durationFrames, brandKit }) => [
        track('Video', 1, [
            videoClip({
                startFrame: 0,
                durationFrames,
                src: 'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
                enter: 'fade',
                exit: 'fade',
            }),
        ]),
        track('Text', 2, [
            textClip({
                startFrame: 0,
                durationFrames,
                content: 'OPEN HOUSE',
                fontSize: 11,
                fontWeight: 800,
                color: '#FFFFFF',
                backgroundColor: brandKit.accentColor,
                layout: { x: 5, y: 30, width: 90, height: 14 },
                enter: 'scale-pop',
            }),
            textClip({
                startFrame: Math.floor(fps * 1.5),
                durationFrames: durationFrames - Math.floor(fps * 1.5),
                content: 'Tonight · 6–8pm',
                fontSize: 7,
                fontWeight: 700,
                color: '#FFFFFF',
                layout: { x: 5, y: 50, width: 90, height: 12 },
                enter: 'slide-up',
            }),
            textClip({
                startFrame: Math.floor(fps * 3),
                durationFrames: durationFrames - Math.floor(fps * 3),
                content: '142 Maple Ave',
                fontSize: 5,
                fontWeight: 500,
                color: '#FFFFFF',
                layout: { x: 5, y: 78, width: 90, height: 10 },
                enter: 'fade',
            }),
        ]),
    ],
    'restaurant-table-tonight': ({ fps, durationFrames, brandKit }) => [
        track('Video', 1, [
            videoClip({
                startFrame: 0,
                durationFrames,
                src: 'https://videos.pexels.com/video-files/31515004/13434969_360_640_60fps.mp4',
                enter: 'fade',
                exit: 'fade-blur',
            }),
        ]),
        track('Text', 2, [
            textClip({
                startFrame: 0,
                durationFrames: Math.floor(fps * 3),
                content: 'Hungry?',
                fontSize: 9,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 35, width: 90, height: 14 },
                enter: 'fade',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: Math.floor(fps * 3),
                durationFrames: durationFrames - Math.floor(fps * 3),
                content: 'Tables open tonight',
                fontSize: 6,
                fontWeight: 700,
                color: '#FFFFFF',
                layout: { x: 5, y: 38, width: 90, height: 10 },
                enter: 'slide-up',
            }),
            textClip({
                startFrame: Math.floor(fps * 4.5),
                durationFrames: durationFrames - Math.floor(fps * 4.5),
                content: 'RESERVE NOW',
                fontSize: 6,
                fontWeight: 800,
                color: '#FFFFFF',
                backgroundColor: brandKit.primaryColor,
                layout: { x: 22, y: 78, width: 56, height: 10 },
                enter: 'scale-pop',
            }),
        ]),
    ],
    'fashion-arrival': ({ fps, durationFrames, brandKit }) => {
        const cuts = 4
        const cutFrames = Math.floor(durationFrames / cuts)
        const sources = [
            'https://videos.pexels.com/video-files/31508697/13432546_360_640_60fps.mp4',
            'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
            'https://videos.pexels.com/video-files/31508697/13432546_360_640_60fps.mp4',
            'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
        ]
        return [
            track('Video', 1, Array.from({ length: cuts }).map((_, i) =>
                videoClip({
                    startFrame: i * cutFrames,
                    durationFrames: i === cuts - 1 ? durationFrames - i * cutFrames : cutFrames,
                    src: sources[i],
                    enter: i % 2 === 0 ? 'slide-up' : 'scale-pop',
                    exit: 'fade',
                }),
            )),
            track('Text', 2, [
                textClip({
                    startFrame: 0,
                    durationFrames,
                    content: 'NEW · ARRIVAL',
                    fontSize: 9,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.accentColor,
                    layout: { x: 10, y: 75, width: 80, height: 12 },
                    enter: 'slide-up',
                    exit: 'fade',
                }),
            ]),
        ]
    },
    'gym-no-excuses': ({ fps, durationFrames, brandKit }) => {
        const half = Math.floor(durationFrames / 2)
        return [
            track('Video', 1, [
                videoClip({
                    startFrame: 0,
                    durationFrames: half,
                    src: 'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
                    enter: 'scale-pop',
                }),
                videoClip({
                    startFrame: half,
                    durationFrames: durationFrames - half,
                    src: 'https://videos.pexels.com/video-files/31508697/13432546_360_640_60fps.mp4',
                    enter: 'slide-up',
                }),
            ]),
            track('Text', 2, [
                textClip({
                    startFrame: 0,
                    durationFrames: half,
                    content: 'NO EXCUSES',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 42, width: 90, height: 16 },
                    enter: 'scale-pop',
                    exit: 'fade-blur',
                }),
                textClip({
                    startFrame: half,
                    durationFrames: durationFrames - half,
                    content: 'BOOK A TRIAL',
                    fontSize: 7,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.primaryColor,
                    layout: { x: 15, y: 78, width: 70, height: 12 },
                    enter: 'slide-up',
                }),
            ]),
        ]
    },
    'salon-glow-up': ({ fps, durationFrames, brandKit }) => {
        const sceneFrames = Math.floor(durationFrames / 2)
        return [
            track('Video', 1, [
                videoClip({
                    startFrame: 0,
                    durationFrames: sceneFrames,
                    src: 'https://videos.pexels.com/video-files/31515004/13434969_360_640_60fps.mp4',
                    enter: 'fade',
                }),
                videoClip({
                    startFrame: sceneFrames,
                    durationFrames: durationFrames - sceneFrames,
                    src: 'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
                    enter: 'fade',
                }),
            ]),
            track('Text', 2, [
                textClip({
                    startFrame: 0,
                    durationFrames,
                    content: 'GLOW UP',
                    fontSize: 9,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 38, width: 90, height: 14 },
                    enter: 'fade',
                }),
                textClip({
                    startFrame: Math.floor(fps * 3),
                    durationFrames: durationFrames - Math.floor(fps * 3),
                    content: 'Book your moment',
                    fontSize: 5,
                    fontWeight: 600,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.accentColor,
                    layout: { x: 18, y: 78, width: 64, height: 10 },
                    enter: 'slide-up',
                }),
            ]),
        ]
    },
    'cafe-morning-pour': ({ fps, durationFrames, brandKit }) => [
        track('Video', 1, [
            videoClip({
                startFrame: 0,
                durationFrames,
                src: 'https://videos.pexels.com/video-files/31508697/13432546_360_640_60fps.mp4',
                enter: 'fade',
                exit: 'fade',
            }),
        ]),
        track('Text', 2, [
            textClip({
                startFrame: 0,
                durationFrames: Math.floor(fps * 2.5),
                content: 'Good morning.',
                fontSize: 7,
                fontWeight: 700,
                color: '#FFFFFF',
                layout: { x: 5, y: 70, width: 90, height: 12 },
                enter: 'fade',
                exit: 'fade',
            }),
            textClip({
                startFrame: Math.floor(fps * 2.5),
                durationFrames: durationFrames - Math.floor(fps * 2.5),
                content: 'OPEN · 6AM',
                fontSize: 9,
                fontWeight: 800,
                color: '#FFFFFF',
                backgroundColor: brandKit.primaryColor,
                layout: { x: 15, y: 70, width: 70, height: 14 },
                enter: 'scale-pop',
            }),
        ]),
    ],
    'services-quick-pitch': ({ fps, durationFrames, brandKit }) => [
        track('Video', 1, [
            videoClip({
                startFrame: 0,
                durationFrames,
                src: 'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
                volume: 0,
                enter: 'fade',
            }),
        ]),
        track('Text', 2, [
            textClip({
                startFrame: 0,
                durationFrames: Math.floor(fps * 2),
                content: 'Local Pros You Can Trust',
                fontSize: 6,
                fontWeight: 800,
                color: '#FFFFFF',
                layout: { x: 5, y: 22, width: 90, height: 12 },
                enter: 'fade',
                exit: 'fade-blur',
            }),
            textClip({
                startFrame: Math.floor(fps * 2),
                durationFrames: Math.floor(fps * 2),
                content: '✓ Same-day service',
                fontSize: 5,
                fontWeight: 600,
                color: '#FFFFFF',
                layout: { x: 8, y: 38, width: 84, height: 9 },
                enter: 'slide-up',
                exit: 'fade',
            }),
            textClip({
                startFrame: Math.floor(fps * 4),
                durationFrames: Math.floor(fps * 2),
                content: '✓ Free estimates',
                fontSize: 5,
                fontWeight: 600,
                color: '#FFFFFF',
                layout: { x: 8, y: 50, width: 84, height: 9 },
                enter: 'slide-up',
                exit: 'fade',
            }),
            textClip({
                startFrame: Math.floor(fps * 6),
                durationFrames: Math.floor(fps * 2),
                content: '✓ 5-year warranty',
                fontSize: 5,
                fontWeight: 600,
                color: '#FFFFFF',
                layout: { x: 8, y: 62, width: 84, height: 9 },
                enter: 'slide-up',
                exit: 'fade',
            }),
            textClip({
                startFrame: Math.floor(fps * 7),
                durationFrames: durationFrames - Math.floor(fps * 7),
                content: 'CALL TODAY',
                fontSize: 7,
                fontWeight: 800,
                color: '#FFFFFF',
                backgroundColor: brandKit.primaryColor,
                layout: { x: 18, y: 80, width: 64, height: 11 },
                enter: 'scale-pop',
            }),
        ]),
    ],
    'match-night': ({ fps, durationFrames, brandKit }) => {
        const cuts = 3
        const cutFrames = Math.floor(durationFrames / cuts)
        const sources = [
            'https://videos.pexels.com/video-files/31525167/13437855_360_640_30fps.mp4',
            'https://videos.pexels.com/video-files/31508697/13432546_360_640_60fps.mp4',
            'https://videos.pexels.com/video-files/31508697/13432546_360_640_60fps.mp4',
        ]
        return [
            track('Video', 1, Array.from({ length: cuts }).map((_, i) =>
                videoClip({
                    startFrame: i * cutFrames,
                    durationFrames: i === cuts - 1 ? durationFrames - i * cutFrames : cutFrames,
                    src: sources[i],
                    enter: 'scale-pop',
                    exit: 'fade',
                }),
            )),
            track('Text', 2, [
                textClip({
                    startFrame: 0,
                    durationFrames,
                    content: 'MATCH NIGHT',
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.accentColor,
                    layout: { x: 5, y: 75, width: 90, height: 14 },
                    enter: 'slide-up',
                }),
                textClip({
                    startFrame: Math.floor(fps * 1.5),
                    durationFrames: durationFrames - Math.floor(fps * 1.5),
                    content: 'FRI · 7PM',
                    fontSize: 7,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    layout: { x: 5, y: 18, width: 90, height: 10 },
                    enter: 'fade',
                }),
            ]),
        ]
    },
    'auto-detail-shine': ({ fps, durationFrames, brandKit }) => {
        const half = Math.floor(durationFrames / 2)
        return [
            track('Video', 1, [
                videoClip({
                    startFrame: 0,
                    durationFrames: half,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                }),
                videoClip({
                    startFrame: half,
                    durationFrames: durationFrames - half,
                    src: 'https://videos.pexels.com/video-files/3044090/3044090-hd_1920_1080_24fps.mp4',
                    enter: 'fade',
                }),
            ]),
            track('Text', 2, [
                textClip({
                    startFrame: 0,
                    durationFrames: half,
                    content: 'BEFORE',
                    fontSize: 5,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: '#00000099',
                    layout: { x: 4, y: 6, width: 22, height: 8 },
                    enter: 'fade',
                    exit: 'fade',
                }),
                textClip({
                    startFrame: half,
                    durationFrames: durationFrames - half,
                    content: 'AFTER',
                    fontSize: 5,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.primaryColor,
                    layout: { x: 4, y: 6, width: 22, height: 8 },
                    enter: 'fade',
                }),
                textClip({
                    startFrame: half,
                    durationFrames: durationFrames - half,
                    content: 'Full Detail · From $89',
                    fontSize: 5,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    backgroundColor: brandKit.accentColor,
                    layout: { x: 35, y: 84, width: 60, height: 10 },
                    enter: 'slide-up',
                }),
            ]),
        ]
    },
}

// ─── Brand kit reapply ─────────────────────────────────────────────

/**
 * Walk a document and swap any color that exactly matches the
 * stored snapshot's brand colors with the new snapshot's value.
 * Conservative — won't touch hand-picked colors that don't match
 * the previous brand. Operators always have full undo-via-history
 * to revert.
 */
export function reapplyBrandKit(
    document: SocialVideoDocument,
    next: BrandKitSnapshot,
): SocialVideoDocument {
    const old = document.brandKit?.snapshot ?? DEFAULT_BRAND_KIT_SNAPSHOT
    const colorMap: Record<string, string> = {
        [old.primaryColor.toLowerCase()]: next.primaryColor,
        [old.secondaryColor.toLowerCase()]: next.secondaryColor,
        [old.accentColor.toLowerCase()]: next.accentColor,
    }
    const remap = (color: string | null | undefined): string | null | undefined => {
        if (!color) return color
        return colorMap[color.toLowerCase()] ?? color
    }
    return {
        ...document,
        tracks: document.tracks.map((track) => ({
            ...track,
            clips: track.clips.map((clip) => {
                if (clip.source.kind !== 'text') return clip
                return {
                    ...clip,
                    source: {
                        ...clip.source,
                        styles: {
                            ...clip.source.styles,
                            color: remap(clip.source.styles.color) ?? clip.source.styles.color,
                            backgroundColor: remap(clip.source.styles.backgroundColor),
                        },
                    },
                }
            }),
        })),
        brandKit: {
            ...document.brandKit,
            snapshot: next,
        },
    }
}
