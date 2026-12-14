/**
 * Sticker catalog — curated inline SVG stickers shipped with the
 * editor. Same dual-renderer pattern as captions / animations: the
 * lookup is a pure function so browser <Player> and Lambda see the
 * exact same artwork.
 *
 * Stickers are stored as raw SVG strings rather than asset files
 * because:
 *   - They render identically in Player + Lambda without any URL
 *     fetching or signed-URL plumbing.
 *   - They tint via CSS `color` + `currentColor` fills with no
 *     re-rasterization.
 *   - The bundle cost is minimal (each sticker < 1 KB, the whole
 *     catalog ~ 10 KB gzipped).
 *
 * To add a sticker: append to STICKER_CATALOG. Use `currentColor`
 * for fills/strokes that should respect the tint. Hard-code colors
 * (e.g. emerald for a "SOLD" badge) where the brand of the sticker
 * matters more than the operator's tint choice.
 */

export type StickerCategory = 'callouts' | 'reactions' | 'arrows' | 'badges' | 'shapes' | 'emoji'

export type StickerDefinition = {
    id: string
    label: string
    category: StickerCategory
    /** Default tint applied when the operator hasn't picked one. */
    defaultTint: string
    /** Inline SVG markup OR a CDN URL — exactly one is set.
     *
     *  - `svg`: hand-crafted stickers. Tintable via currentColor in
     *    fill / stroke. Bundle cost = inline string (~1 KB each).
     *  - `imgUrl`: external CDN-hosted SVG (e.g. Twemoji emojis via
     *    jsdelivr). Renderer uses `<img src>`, no inline DOM, no
     *    tinting. Zero bundle cost beyond the URL string — lets us
     *    ship 100+ emoji stickers without bloating the bundle. */
    svg?: string
    imgUrl?: string
}

/**
 * Twemoji codepoint + label tuples. Each becomes a sticker with
 * `imgUrl: https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/{codepoint}.svg`
 *
 * Curated for SMB social media use — faces / hearts / hands /
 * money / food / hype reactions. Multi-codepoint emojis (skin
 * tones, ZWJ sequences) are intentionally omitted; their CDN
 * filenames are dash-separated which complicates the URL builder
 * and they're rarely needed for marketing video stickers.
 */
const EMOJI_DEFINITIONS: ReadonlyArray<readonly [codepoint: string, label: string]> = [
    // Faces & emotions
    ['1f600', 'Grinning face'],
    ['1f604', 'Smiling face'],
    ['1f60d', 'Heart-eyes face'],
    ['1f970', 'Smiling face with hearts'],
    ['1f60e', 'Cool face with sunglasses'],
    ['1f929', 'Star-struck face'],
    ['1f602', 'Face with tears of joy'],
    ['1f973', 'Partying face'],
    ['1f618', 'Face blowing a kiss'],
    ['1f644', 'Face with rolling eyes'],
    ['1f914', 'Thinking face'],
    ['1f636', 'Face without mouth'],
    ['1f62d', 'Loudly crying face'],
    ['1f631', 'Face screaming in fear'],
    ['1f60a', 'Smiling face with smiling eyes'],
    // Hearts
    ['2764', 'Red heart'],
    ['1f9e1', 'Orange heart'],
    ['1f49b', 'Yellow heart'],
    ['1f49a', 'Green heart'],
    ['1f499', 'Blue heart'],
    ['1f49c', 'Purple heart'],
    ['1f5a4', 'Black heart'],
    ['1f90d', 'White heart'],
    ['1f496', 'Sparkling heart'],
    ['1f495', 'Two hearts'],
    ['1f49e', 'Revolving hearts'],
    ['1f493', 'Beating heart'],
    ['1f497', 'Growing heart'],
    ['1f494', 'Broken heart'],
    // Hype reactions
    ['1f525', 'Fire'],
    ['2728', 'Sparkles'],
    ['2b50', 'Star'],
    ['1f31f', 'Glowing star'],
    ['1f4ab', 'Dizzy'],
    ['1f4af', '100 points'],
    ['1f4a5', 'Boom'],
    ['1f389', 'Party popper'],
    ['1f38a', 'Confetti ball'],
    ['1f381', 'Wrapped gift'],
    ['1f3c6', 'Trophy'],
    ['1f947', 'First place medal'],
    ['1f680', 'Rocket'],
    ['1f308', 'Rainbow'],
    // Hands & gestures
    ['1f44d', 'Thumbs up'],
    ['1f44e', 'Thumbs down'],
    ['1f44f', 'Clapping hands'],
    ['1f64c', 'Raised hands'],
    ['1f4aa', 'Flexed biceps'],
    ['1f44c', 'OK hand'],
    ['270c', 'Victory hand'],
    ['1f91d', 'Handshake'],
    ['1f64f', 'Folded hands'],
    ['1f44a', 'Oncoming fist'],
    ['1f64b', 'Person raising hand'],
    ['1f91e', 'Crossed fingers'],
    // Business & commerce
    ['1f4b0', 'Money bag'],
    ['1f4b5', 'Dollar banknote'],
    ['1f4b8', 'Money with wings'],
    ['1f4b3', 'Credit card'],
    ['1f4c8', 'Chart increasing'],
    ['1f4c9', 'Chart decreasing'],
    ['1f4ca', 'Bar chart'],
    ['1f4bc', 'Briefcase'],
    ['1f3af', 'Direct hit'],
    ['1f4a1', 'Light bulb'],
    ['1f4cc', 'Pushpin'],
    ['1f4c5', 'Calendar'],
    ['23f0', 'Alarm clock'],
    ['23f1', 'Stopwatch'],
    ['1f527', 'Wrench'],
    ['1f4a3', 'Bomb'],
    // Food & drink (restaurants / cafes)
    ['1f355', 'Pizza'],
    ['1f354', 'Hamburger'],
    ['1f35f', 'French fries'],
    ['1f32e', 'Taco'],
    ['1f363', 'Sushi'],
    ['1f366', 'Ice cream'],
    ['1f369', 'Doughnut'],
    ['1f36a', 'Cookie'],
    ['1f370', 'Cake'],
    ['1f382', 'Birthday cake'],
    ['2615', 'Hot beverage'],
    ['1f375', 'Teacup'],
    ['1f964', 'Cup with straw'],
    ['1f37a', 'Beer mug'],
    ['1f377', 'Wine glass'],
    ['1f37e', 'Champagne'],
    ['1f95f', 'Dumpling'],
    // Nature & travel
    ['1f31e', 'Sun with face'],
    ['1f319', 'Crescent moon'],
    ['1f30e', 'Globe Americas'],
    ['2600', 'Sun'],
    ['1f30a', 'Water wave'],
    ['1f3d6', 'Beach with umbrella'],
    ['2708', 'Airplane'],
    ['1f3dd', 'Desert island'],
    ['1f697', 'Automobile'],
    ['1f3e0', 'House'],
    ['1f3eb', 'School'],
    // Sports / activities / media
    ['26bd', 'Soccer ball'],
    ['1f3c0', 'Basketball'],
    ['1f3be', 'Tennis'],
    ['1f3ae', 'Video game'],
    ['1f3b5', 'Musical note'],
    ['1f3b6', 'Musical notes'],
    ['1f4f7', 'Camera'],
    ['1f4f8', 'Camera with flash'],
    ['1f3ac', 'Clapper board'],
    ['1f3a4', 'Microphone'],
    ['1f3a7', 'Headphones'],
    // Tech / office
    ['1f4f1', 'Mobile phone'],
    ['1f4bb', 'Laptop'],
    ['1f5a5', 'Desktop computer'],
    ['1f4e7', 'E-mail'],
    ['1f4de', 'Telephone receiver'],
    ['1f4fa', 'Television'],
    ['1f514', 'Bell'],
    ['1f512', 'Locked'],
    ['1f513', 'Unlocked'],
    ['1f511', 'Key'],
    // Misc commonly used
    ['2705', 'Check mark button'],
    ['274c', 'Cross mark'],
    ['26a0', 'Warning'],
    ['1f480', 'Skull'],
    ['1f47b', 'Ghost'],
    ['1f440', 'Eyes'],
    ['1f6a8', 'Police car light'],
    ['1f4a4', 'Zzz'],
    ['1f4ac', 'Speech balloon'],
    ['2b06', 'Up arrow'],
    ['2b07', 'Down arrow'],
    ['2b05', 'Left arrow'],
    ['27a1', 'Right arrow'],
]

export const STICKER_CATALOG: StickerDefinition[] = [
    // ─── Callouts ───────────────────────────────────────────────
    {
        id: 'callout-new',
        label: 'NEW badge',
        category: 'callouts',
        defaultTint: '#F97316',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="currentColor"/><text x="50" y="58" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="800" font-size="24" fill="white">NEW</text></svg>',
    },
    {
        id: 'callout-sale',
        label: 'SALE badge',
        category: 'callouts',
        defaultTint: '#DC2626',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="currentColor"/><text x="50" y="58" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="800" font-size="22" fill="white">SALE</text></svg>',
    },
    {
        id: 'callout-sold',
        label: 'SOLD stamp',
        category: 'callouts',
        defaultTint: '#10B981',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 60"><rect x="2" y="2" width="136" height="56" rx="6" fill="none" stroke="currentColor" stroke-width="4"/><text x="70" y="42" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="800" font-size="32" fill="currentColor">SOLD</text></svg>',
    },
    {
        id: 'callout-limited',
        label: 'LIMITED tag',
        category: 'callouts',
        defaultTint: '#7C3AED',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 50"><path d="M0 0 L150 0 L160 25 L150 50 L0 50 Z" fill="currentColor"/><circle cx="145" cy="25" r="4" fill="white"/><text x="70" y="33" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="700" font-size="18" fill="white">LIMITED</text></svg>',
    },
    {
        id: 'callout-percent-off',
        label: '% OFF circle',
        category: 'callouts',
        defaultTint: '#F59E0B',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="currentColor"/><text x="50" y="48" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="800" font-size="32" fill="white">%</text><text x="50" y="72" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="700" font-size="14" fill="white">OFF</text></svg>',
    },
    // ─── Reactions ──────────────────────────────────────────────
    {
        id: 'reaction-fire',
        label: 'Fire',
        category: 'reactions',
        defaultTint: '#F97316',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 10 C 60 25, 70 35, 70 50 C 70 65, 60 78, 50 78 C 40 78, 30 65, 30 50 C 30 38, 38 30, 50 10 Z" fill="currentColor"/><path d="M50 35 C 55 45, 60 50, 60 60 C 60 68, 55 75, 50 75 C 45 75, 40 68, 40 60 C 40 52, 45 47, 50 35 Z" fill="white" opacity="0.7"/></svg>',
    },
    {
        id: 'reaction-sparkle',
        label: 'Sparkle',
        category: 'reactions',
        defaultTint: '#FBBF24',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 10 L55 45 L90 50 L55 55 L50 90 L45 55 L10 50 L45 45 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'reaction-heart',
        label: 'Heart',
        category: 'reactions',
        defaultTint: '#EC4899',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 88 C 28 70, 8 52, 8 32 C 8 18, 20 8, 32 8 C 40 8, 46 12, 50 18 C 54 12, 60 8, 68 8 C 80 8, 92 18, 92 32 C 92 52, 72 70, 50 88 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'reaction-star',
        label: 'Star',
        category: 'reactions',
        defaultTint: '#FBBF24',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 8 L62 38 L94 38 L68 58 L78 90 L50 70 L22 90 L32 58 L6 38 L38 38 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'reaction-thumbs-up',
        label: 'Thumbs up',
        category: 'reactions',
        defaultTint: '#10B981',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M30 88 L30 42 L46 42 L52 16 C 52 12, 56 10, 60 12 C 66 14, 68 22, 64 32 L60 42 L82 42 C 88 42, 92 46, 90 52 L84 80 C 82 86, 78 88, 72 88 Z" fill="currentColor"/></svg>',
    },
    // ─── Arrows ─────────────────────────────────────────────────
    {
        id: 'arrow-up',
        label: 'Arrow up',
        category: 'arrows',
        defaultTint: '#FFFFFF',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 10 L80 50 L62 50 L62 90 L38 90 L38 50 L20 50 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'arrow-down',
        label: 'Arrow down',
        category: 'arrows',
        defaultTint: '#FFFFFF',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 90 L80 50 L62 50 L62 10 L38 10 L38 50 L20 50 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'arrow-right',
        label: 'Arrow right',
        category: 'arrows',
        defaultTint: '#FFFFFF',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M90 50 L50 20 L50 38 L10 38 L10 62 L50 62 L50 80 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'arrow-curve',
        label: 'Curved arrow',
        category: 'arrows',
        defaultTint: '#FFFFFF',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 80 Q 30 20, 70 30 L 60 18 L 90 35 L 70 60 L 80 42 Q 40 35, 25 80 Z" fill="currentColor"/></svg>',
    },
    // ─── Badges ─────────────────────────────────────────────────
    {
        id: 'badge-check',
        label: 'Check badge',
        category: 'badges',
        defaultTint: '#10B981',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="currentColor"/><path d="M28 52 L44 68 L74 36" stroke="white" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
    },
    {
        id: 'badge-five-star',
        label: '5-star badge',
        category: 'badges',
        defaultTint: '#FBBF24',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60"><g fill="currentColor"><path d="M20 8 L24 22 L38 22 L26 30 L30 44 L20 36 L10 44 L14 30 L2 22 L16 22 Z"/><path d="M60 8 L64 22 L78 22 L66 30 L70 44 L60 36 L50 44 L54 30 L42 22 L56 22 Z"/><path d="M100 8 L104 22 L118 22 L106 30 L110 44 L100 36 L90 44 L94 30 L82 22 L96 22 Z"/><path d="M140 8 L144 22 L158 22 L146 30 L150 44 L140 36 L130 44 L134 30 L122 22 L136 22 Z"/><path d="M180 8 L184 22 L198 22 L186 30 L190 44 L180 36 L170 44 L174 30 L162 22 L176 22 Z"/></g></svg>',
    },
    // ─── Shapes ─────────────────────────────────────────────────
    // Solid geometric shapes for backgrounds / frames / dividers.
    // All currentColor so they tint to whatever the operator picks.
    {
        id: 'shape-circle',
        label: 'Circle',
        category: 'shapes',
        defaultTint: '#6366F1',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="currentColor"/></svg>',
    },
    {
        id: 'shape-square',
        label: 'Square',
        category: 'shapes',
        defaultTint: '#EC4899',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="6" y="6" width="88" height="88" rx="8" fill="currentColor"/></svg>',
    },
    {
        id: 'shape-triangle',
        label: 'Triangle',
        category: 'shapes',
        defaultTint: '#F59E0B',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 6 L94 86 L6 86 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'shape-hexagon',
        label: 'Hexagon',
        category: 'shapes',
        defaultTint: '#10B981',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'shape-diamond',
        label: 'Diamond',
        category: 'shapes',
        defaultTint: '#0EA5E9',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 6 L94 50 L50 94 L6 50 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'shape-ring',
        label: 'Ring',
        category: 'shapes',
        defaultTint: '#FFFFFF',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="8"/></svg>',
    },
    {
        id: 'shape-burst',
        label: 'Starburst',
        category: 'shapes',
        defaultTint: '#FBBF24',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 4 L57 30 L82 14 L73 41 L98 50 L73 59 L82 86 L57 70 L50 96 L43 70 L18 86 L27 59 L2 50 L27 41 L18 14 L43 30 Z" fill="currentColor"/></svg>',
    },
    {
        id: 'shape-banner',
        label: 'Banner ribbon',
        category: 'shapes',
        defaultTint: '#DC2626',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60"><path d="M0 12 L185 12 L200 30 L185 48 L0 48 L15 30 Z" fill="currentColor"/><path d="M15 30 L0 30" fill="none" stroke="rgba(0,0,0,0.2)" stroke-width="2"/></svg>',
    },
    // ─── Emoji (Twemoji via jsdelivr CDN) ───────────────────────
    // ~120 popular emojis for SMB social media. Sourced from
    // Twemoji (CC BY 4.0, attribution shown in app credits). Each
    // entry references a single SVG by codepoint at the public
    // jsdelivr CDN — zero bundle cost, ~10 KB ungzipped per emoji
    // when actually loaded.
    ...EMOJI_DEFINITIONS.map(([codepoint, label]): StickerDefinition => ({
        id: `emoji-${codepoint}`,
        label,
        category: 'emoji',
        defaultTint: '#000000', // unused — imgUrl renderer ignores tint
        imgUrl: `https://cdn.jsdelivr.net/gh/twitter/twemoji@latest/assets/svg/${codepoint}.svg`,
    })),
]

const STICKER_BY_ID = new Map<string, StickerDefinition>(
    STICKER_CATALOG.map((s) => [s.id, s]),
)

export function findSticker(id: string): StickerDefinition | null {
    return STICKER_BY_ID.get(id) ?? null
}

/** Group the catalog by category for the asset browser's tile grid. */
export function listStickersByCategory(): Record<StickerCategory, StickerDefinition[]> {
    const out: Record<StickerCategory, StickerDefinition[]> = {
        callouts: [],
        reactions: [],
        arrows: [],
        badges: [],
        shapes: [],
        emoji: [],
    }
    for (const s of STICKER_CATALOG) {
        out[s.category].push(s)
    }
    return out
}
