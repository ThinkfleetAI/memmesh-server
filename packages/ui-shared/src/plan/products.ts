/**
 * Product registry shared across apps. Each product maps to one of the
 * standalone frontends (platform / growth / shield) or to a shared
 * capability mounted inside those frontends.
 *
 * `id` doubles as the key used in `plan.enabledProducts: string[]`.
 */

export type ProductId =
    | 'platform'       // app.thinkfleet.ai — developer / automation / MCP / knowledge / org / projects
    | 'growth'         // growth.thinkfleet.ai — AI Receptionist, Reputation, Reactivation, Voice, CRM
    | 'shield'         // shield.thinkfleet.ai — AI governance, shadow AI, evidence pack, audit events
    | 'automation'     // Flows + Pieces — lives in platform app, exposed as a product slot
    | 'engagement'     // AI chatbots + memory + engagement rules — lives in platform app
    | 'voice'          // Voice — lives in growth app as section
    | 'reputation'     // Reputation — lives in growth app as section
    | 'reactivation'   // Reactivation — lives in growth app as section
    | 'mcp'            // MCP services — platform app section
    | 'data_catalog'   // Data Catalog — platform app section
    | 'org'            // Org chart / goals / budget — platform app section
    | 'projects'       // Org projects / kanban — platform app section
    | 'developer_tools' // API keys, webhooks, OAuth apps — platform app section

export type ProductApp = 'platform' | 'growth' | 'shield'

export type ProductDescriptor = {
    /** Unique product key. Matches plan.enabledProducts entries. */
    id: ProductId
    /** Human-readable label for the switcher / paywalls. */
    name: string
    /** Short one-line blurb for the paywall card. */
    description: string
    /** Which standalone app renders this product. */
    app: ProductApp
    /** Category for grouping in the switcher. */
    category: 'core' | 'verticals' | 'platform'
}

export const PRODUCTS: Record<ProductId, ProductDescriptor> = {
    platform: {
        id: 'platform',
        name: 'Developer',
        description: 'Flows, MCP services, knowledge base, developer containers, data catalog, org, projects.',
        app: 'platform',
        category: 'platform',
    },
    growth: {
        id: 'growth',
        name: 'Growth Edition',
        description: 'AI Receptionist, Reputation Autopilot, Customer Reactivation for SMB owner-operators.',
        app: 'growth',
        category: 'verticals',
    },
    shield: {
        id: 'shield',
        name: 'Shield',
        description: 'AI governance — shadow AI, audit events, evidence pack, AI BOM.',
        app: 'shield',
        category: 'verticals',
    },
    automation: {
        id: 'automation',
        name: 'Automation',
        description: 'Flows, pieces, triggers — the orchestration engine.',
        app: 'platform',
        category: 'core',
    },
    engagement: {
        id: 'engagement',
        name: 'Engagement',
        description: 'AI conversations with persistent memory across channels.',
        app: 'platform',
        category: 'core',
    },
    voice: {
        id: 'voice',
        name: 'Voice',
        description: 'AI voice calls — agents, phone numbers, call history, analytics.',
        app: 'growth',
        category: 'core',
    },
    reputation: {
        id: 'reputation',
        name: 'Reputation',
        description: 'Review management — auto-reply, cadences, GBP.',
        app: 'growth',
        category: 'core',
    },
    reactivation: {
        id: 'reactivation',
        name: 'Reactivation',
        description: 'Lapsed-customer win-back cadences with AI personalization.',
        app: 'growth',
        category: 'core',
    },
    mcp: {
        id: 'mcp',
        name: 'MCP Services',
        description: 'MCP servers, piece tools, external services, industry packs.',
        app: 'platform',
        category: 'platform',
    },
    data_catalog: {
        id: 'data_catalog',
        name: 'Data Catalog',
        description: 'Discovery, lineage, quality, connected systems.',
        app: 'platform',
        category: 'platform',
    },
    org: {
        id: 'org',
        name: 'Org',
        description: 'Org chart, positions, goals, budgets, status reports.',
        app: 'platform',
        category: 'platform',
    },
    projects: {
        id: 'projects',
        name: 'Projects',
        description: 'Boards, tasks, integrations, repositories.',
        app: 'platform',
        category: 'platform',
    },
    developer_tools: {
        id: 'developer_tools',
        name: 'Developer Tools',
        description: 'API keys, webhooks, OAuth apps, signing keys.',
        app: 'platform',
        category: 'platform',
    },
}

export const ALL_PRODUCT_IDS: ProductId[] = Object.keys(PRODUCTS) as ProductId[]

export const ALL_APPS: ProductApp[] = ['platform', 'growth', 'shield']

export function productsByApp(app: ProductApp): ProductDescriptor[] {
    return Object.values(PRODUCTS).filter((p) => p.app === app)
}

export function isProductEnabled(enabled: readonly string[] | undefined | null, id: ProductId): boolean {
    if (!enabled) return false
    return enabled.includes(id)
}

export function resolveStandaloneApps(enabled: readonly string[] | undefined | null): ProductDescriptor[] {
    // Return the set of standalone-app products (platform/growth/shield) the tenant has access to.
    // Used to populate the top-level app switcher.
    return ALL_APPS
        .map((app) => PRODUCTS[app as ProductId])
        .filter((p) => isProductEnabled(enabled, p.id))
}
