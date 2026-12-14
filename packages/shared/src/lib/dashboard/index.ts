import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'

// ─── Enums ───────────────────────────────────────────────────────────

export enum DashboardTileType {
    // ── Original tiles ──
    EMAIL_SUMMARY = 'EMAIL_SUMMARY',
    CALENDAR_TODAY = 'CALENDAR_TODAY',
    TOKEN_USAGE = 'TOKEN_USAGE',
    AGENT_ACTIVITY = 'AGENT_ACTIVITY',
    PROACTIVE_INSIGHTS = 'PROACTIVE_INSIGHTS',
    QUICK_ACTIONS = 'QUICK_ACTIONS',
    AI_CHAT = 'AI_CHAT',
    CUSTOM_MCP = 'CUSTOM_MCP',
    WEATHER = 'WEATHER',
    RECENT_DOCUMENTS = 'RECENT_DOCUMENTS',
    SCHEDULED_TASKS = 'SCHEDULED_TASKS',
    SANDBOX_WIDGET = 'SANDBOX_WIDGET',
    DYNAMIC_CHART = 'DYNAMIC_CHART',

    // ── Feature tiles ──
    TOP_CUSTOMERS = 'TOP_CUSTOMERS',
    LOW_STOCK_VARIANTS = 'LOW_STOCK_VARIANTS',
    TODAYS_ACTIVITY = 'TODAYS_ACTIVITY',
    STOCK_TRACKER = 'STOCK_TRACKER',
    SOCIAL_FEED = 'SOCIAL_FEED',
    NEWS_FEED = 'NEWS_FEED',
    MEETING_PREP = 'MEETING_PREP',
    TEAM_PULSE = 'TEAM_PULSE',
    PACKAGE_TRACKER = 'PACKAGE_TRACKER',
    FOCUS_TIMER = 'FOCUS_TIMER',
    QUICK_NOTES = 'QUICK_NOTES',
    HABIT_TRACKER = 'HABIT_TRACKER',
    GOAL_PROGRESS = 'GOAL_PROGRESS',
    DAILY_QUOTE = 'DAILY_QUOTE',
    PHOTO_MEMORIES = 'PHOTO_MEMORIES',
    COUNTDOWN_TIMER = 'COUNTDOWN_TIMER',
    BOOKMARKS = 'BOOKMARKS',
    WORLD_CLOCK = 'WORLD_CLOCK',
    CONTACTS = 'CONTACTS',
    EMBED_WIDGET = 'EMBED_WIDGET',

    // ── Connection-aware service tiles ──
    GITHUB_DASHBOARD = 'GITHUB_DASHBOARD',
    GITLAB_MR = 'GITLAB_MR',
    JIRA_BOARD = 'JIRA_BOARD',
    LINEAR_ISSUES = 'LINEAR_ISSUES',
    SLACK_MENTIONS = 'SLACK_MENTIONS',
    HUBSPOT_PIPELINE = 'HUBSPOT_PIPELINE',
    SALESFORCE_DEALS = 'SALESFORCE_DEALS',
    GOOGLE_DRIVE = 'GOOGLE_DRIVE',
    ONEDRIVE_FILES = 'ONEDRIVE_FILES',
    STRIPE_REVENUE = 'STRIPE_REVENUE',
    QUICKBOOKS_SUMMARY = 'QUICKBOOKS_SUMMARY',
    ASANA_TASKS = 'ASANA_TASKS',
    NOTION_PAGES = 'NOTION_PAGES',
    DISCORD_FEED = 'DISCORD_FEED',
    TEAMS_MESSAGES = 'TEAMS_MESSAGES',
    SHOPIFY_ORDERS = 'SHOPIFY_ORDERS',
    ZENDESK_TICKETS = 'ZENDESK_TICKETS',
}

export enum DashboardOnboardingStatus {
    NOT_STARTED = 'NOT_STARTED',
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
}

// ─── Tile Metadata ──────────────────────────────────────────────────

export const DASHBOARD_TILE_METADATA: Record<DashboardTileType, {
    displayName: string
    description: string
    icon: string
    defaultWidth: 1 | 2 | 3
    defaultHeight: 1 | 2
    requiresConnection: boolean
}> = {
    [DashboardTileType.EMAIL_SUMMARY]: {
        displayName: 'Email Summary',
        description: 'Latest emails from your inbox',
        icon: 'Mail',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.CALENDAR_TODAY]: {
        displayName: "Today's Calendar",
        description: "Today's events and meetings",
        icon: 'Calendar',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.TOKEN_USAGE]: {
        displayName: 'Token Usage',
        description: 'Daily AI token consumption',
        icon: 'BarChart3',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.AGENT_ACTIVITY]: {
        displayName: 'Agent Activity',
        description: 'Recent agent conversations',
        icon: 'MessageSquare',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.PROACTIVE_INSIGHTS]: {
        displayName: 'AI Briefing',
        description: 'Your AI assistant surfaces what matters — suggestions, automations, and proactive actions',
        icon: 'Lightbulb',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.QUICK_ACTIONS]: {
        displayName: 'Quick Actions',
        description: 'Shortcut buttons for common tasks',
        icon: 'Zap',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.AI_CHAT]: {
        displayName: 'AI Chat',
        description: 'Embedded AI assistant',
        icon: 'Bot',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.CUSTOM_MCP]: {
        displayName: 'Custom Service',
        description: 'Data from any connected service',
        icon: 'Plug',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: true,
    },
    [DashboardTileType.WEATHER]: {
        displayName: 'Weather',
        description: 'Current weather conditions',
        icon: 'CloudSun',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.RECENT_DOCUMENTS]: {
        displayName: 'Recent Documents',
        description: 'Recently created or modified documents',
        icon: 'FileText',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.SCHEDULED_TASKS]: {
        displayName: 'Scheduled Tasks',
        description: 'Upcoming scheduled task runs',
        icon: 'Clock',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.SANDBOX_WIDGET]: {
        displayName: 'Sandbox Widget',
        description: 'Live widget from a sandbox instance (charts, tickers, apps)',
        icon: 'AppWindow',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.DYNAMIC_CHART]: {
        displayName: 'Live Insights',
        description: 'AI-generated charts and data visualizations based on your activity',
        icon: 'LineChart',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: false,
    },

    // ── Feature tiles ──
    [DashboardTileType.TOP_CUSTOMERS]: {
        displayName: 'Top Customers',
        description: 'Highest-spending customers by lifetime order revenue',
        icon: 'Crown',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.LOW_STOCK_VARIANTS]: {
        displayName: 'Low Stock',
        description: 'Variants at or below threshold availability (on hand − committed)',
        icon: 'AlertTriangle',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.TODAYS_ACTIVITY]: {
        displayName: "Today's Activity",
        description: 'Quotes sent, orders accepted + shipped, and revenue collected today',
        icon: 'Activity',
        defaultWidth: 2,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.STOCK_TRACKER]: {
        displayName: 'Stock & Crypto',
        description: 'Track stocks, crypto, and market indices in real time',
        icon: 'TrendingUp',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.SOCIAL_FEED]: {
        displayName: 'Social Feed',
        description: 'Unified timeline from all connected social accounts',
        icon: 'Share2',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.NEWS_FEED]: {
        displayName: 'News Feed',
        description: 'AI-curated news based on your interests and industry',
        icon: 'Newspaper',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.MEETING_PREP]: {
        displayName: 'Meeting Prep',
        description: 'Pre-meeting briefs with attendee info, emails, and CRM data',
        icon: 'Users',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.TEAM_PULSE]: {
        displayName: 'Team Pulse',
        description: 'Contact activity across Slack, email, and CRM',
        icon: 'HeartPulse',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.PACKAGE_TRACKER]: {
        displayName: 'Package Tracker',
        description: 'Track shipments from connected ecommerce services',
        icon: 'Package',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: true,
    },
    [DashboardTileType.FOCUS_TIMER]: {
        displayName: 'Focus Timer',
        description: 'Pomodoro timer to stay productive',
        icon: 'Timer',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.QUICK_NOTES]: {
        displayName: 'Quick Notes',
        description: 'Scratchpad for quick thoughts and reminders',
        icon: 'StickyNote',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.HABIT_TRACKER]: {
        displayName: 'Habit Tracker',
        description: 'AI-detected streaks and daily habits from your activity',
        icon: 'Flame',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.GOAL_PROGRESS]: {
        displayName: 'Goal Progress',
        description: 'AI-tracked goals from your conversations and activity',
        icon: 'Target',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.DAILY_QUOTE]: {
        displayName: 'Daily Quote',
        description: 'Personalized daily motivation based on your interests',
        icon: 'Quote',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.PHOTO_MEMORIES]: {
        displayName: 'Photo Memories',
        description: 'Photos from Google Drive or OneDrive — on this day last year',
        icon: 'Image',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: true,
    },
    [DashboardTileType.COUNTDOWN_TIMER]: {
        displayName: 'Countdown',
        description: 'Countdown to important dates and deadlines',
        icon: 'Hourglass',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.BOOKMARKS]: {
        displayName: 'Bookmarks',
        description: 'Links and resources saved from AI conversations',
        icon: 'Bookmark',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.WORLD_CLOCK]: {
        displayName: 'World Clock',
        description: 'Multiple timezones at a glance',
        icon: 'Globe',
        defaultWidth: 1,
        defaultHeight: 1,
        requiresConnection: false,
    },
    [DashboardTileType.CONTACTS]: {
        displayName: 'Key Contacts',
        description: 'Important people with recent interaction history',
        icon: 'Contact',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: false,
    },
    [DashboardTileType.EMBED_WIDGET]: {
        displayName: 'Embed',
        description: 'Embed any URL — Figma, Notion, Google Sheets, and more',
        icon: 'ExternalLink',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: false,
    },

    // ── Connection-aware service tiles ──
    [DashboardTileType.GITHUB_DASHBOARD]: {
        displayName: 'GitHub',
        description: 'Open PRs, review requests, and CI status',
        icon: 'Github',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.GITLAB_MR]: {
        displayName: 'GitLab',
        description: 'Merge requests and pipeline status',
        icon: 'GitMerge',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.JIRA_BOARD]: {
        displayName: 'Jira Board',
        description: 'Current sprint board with ticket status',
        icon: 'KanbanSquare',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.LINEAR_ISSUES]: {
        displayName: 'Linear',
        description: 'Assigned issues and project progress',
        icon: 'CircleDot',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.SLACK_MENTIONS]: {
        displayName: 'Slack',
        description: 'Unread mentions and direct messages',
        icon: 'Hash',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.HUBSPOT_PIPELINE]: {
        displayName: 'HubSpot Pipeline',
        description: 'Deal stages and sales pipeline overview',
        icon: 'Handshake',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.SALESFORCE_DEALS]: {
        displayName: 'Salesforce',
        description: 'Opportunities and pipeline value',
        icon: 'DollarSign',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.GOOGLE_DRIVE]: {
        displayName: 'Google Drive',
        description: 'Recent files and shared documents',
        icon: 'HardDrive',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.ONEDRIVE_FILES]: {
        displayName: 'OneDrive',
        description: 'Recent files and shared documents',
        icon: 'Cloud',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.STRIPE_REVENUE]: {
        displayName: 'Stripe Revenue',
        description: 'MRR, recent charges, and payment health',
        icon: 'CreditCard',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.QUICKBOOKS_SUMMARY]: {
        displayName: 'QuickBooks',
        description: 'Profit & loss snapshot and recent transactions',
        icon: 'Receipt',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.ASANA_TASKS]: {
        displayName: 'Asana',
        description: 'My tasks and project status',
        icon: 'CheckSquare',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.NOTION_PAGES]: {
        displayName: 'Notion',
        description: 'Recently edited pages and databases',
        icon: 'BookOpen',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.DISCORD_FEED]: {
        displayName: 'Discord',
        description: 'Server notifications and mentions',
        icon: 'MessageCircle',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.TEAMS_MESSAGES]: {
        displayName: 'Teams',
        description: 'Unread messages and channel activity',
        icon: 'MessagesSquare',
        defaultWidth: 1,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.SHOPIFY_ORDERS]: {
        displayName: 'Shopify Orders',
        description: 'Recent orders, revenue, and fulfillment status',
        icon: 'ShoppingBag',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
    [DashboardTileType.ZENDESK_TICKETS]: {
        displayName: 'Zendesk',
        description: 'Open tickets and support queue',
        icon: 'Headphones',
        defaultWidth: 2,
        defaultHeight: 2,
        requiresConnection: true,
    },
}

// ─── Tile Config ────────────────────────────────────────────────────

export const DashboardTileConfig = Type.Object({
    id: Type.String(),
    type: Type.Enum(DashboardTileType),
    position: Type.Number(),
    width: Type.Union([Type.Literal(1), Type.Literal(2), Type.Literal(3)]),
    height: Type.Union([Type.Literal(1), Type.Literal(2)]),
    config: Type.Record(Type.String(), Type.Any()),
    enabled: Type.Boolean(),
    addedBy: Type.Union([
        Type.Literal('user'),
        Type.Literal('onboarding'),
        Type.Literal('system'),
    ]),
    addedAt: Type.String(),
})
export type DashboardTileConfig = Static<typeof DashboardTileConfig>

// ─── Dashboard Config ───────────────────────────────────────────────

export const DashboardConfig = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    userId: Type.String(),
    onboardingStatus: Type.Enum(DashboardOnboardingStatus),
    onboardingAnswers: Nullable(Type.Any()),
    layout: Type.Array(DashboardTileConfig),
    autoAdjustEnabled: Type.Boolean(),
    lastSuggestedAt: Nullable(Type.String()),
})
export type DashboardConfig = Static<typeof DashboardConfig>

// ─── Tile Cache ─────────────────────────────────────────────────────

export const DashboardTileCache = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    userId: Type.String(),
    tileType: Type.Enum(DashboardTileType),
    tileConfigHash: Type.String(),
    data: Type.Any(),
    expiresAt: Type.String(),
})
export type DashboardTileCache = Static<typeof DashboardTileCache>

// ─── Request/Response Types ─────────────────────────────────────────

export const SaveDashboardLayoutRequest = Type.Object({
    layout: Type.Array(DashboardTileConfig),
    autoAdjustEnabled: Type.Optional(Type.Boolean()),
})
export type SaveDashboardLayoutRequest = Static<typeof SaveDashboardLayoutRequest>

export const AddDashboardTileRequest = Type.Object({
    type: Type.Enum(DashboardTileType),
    width: Type.Optional(Type.Union([Type.Literal(1), Type.Literal(2), Type.Literal(3)])),
    height: Type.Optional(Type.Union([Type.Literal(1), Type.Literal(2)])),
    config: Type.Optional(Type.Record(Type.String(), Type.Any())),
})
export type AddDashboardTileRequest = Static<typeof AddDashboardTileRequest>

export const DashboardTileData = Type.Object({
    tileId: Type.String(),
    tileType: Type.Enum(DashboardTileType),
    data: Type.Any(),
    refreshedAt: Type.String(),
    expiresAt: Type.String(),
})
export type DashboardTileData = Static<typeof DashboardTileData>

export const TileSuggestion = Type.Object({
    id: Type.String(),
    type: Type.Enum(DashboardTileType),
    reason: Type.String(),
    config: Type.Record(Type.String(), Type.Any()),
    confidence: Type.Number(),
})
export type TileSuggestion = Static<typeof TileSuggestion>

export const DashboardChatRequest = Type.Object({
    message: Type.String(),
    tileContext: Type.Optional(Type.Array(Type.Object({
        tileType: Type.Enum(DashboardTileType),
        summary: Type.String(),
    }))),
})
export type DashboardChatRequest = Static<typeof DashboardChatRequest>

export const OnboardingChatRequest = Type.Object({
    message: Type.String(),
    sessionId: Type.Optional(Type.String()),
})
export type OnboardingChatRequest = Static<typeof OnboardingChatRequest>

export const CompleteOnboardingRequest = Type.Object({
    answers: Type.Record(Type.String(), Type.String()),
})
export type CompleteOnboardingRequest = Static<typeof CompleteOnboardingRequest>

// ─── Connection-to-Tile Mapping ────────────────────────────────────
// Maps piece names (OAuth app connections) to the tile types they unlock.
// When a user connects a service, the system auto-discovers available tiles.

export const CONNECTION_TILE_MAP: Record<string, DashboardTileType[]> = {
    // Developer
    '@activepieces/piece-github': [DashboardTileType.GITHUB_DASHBOARD],
    '@activepieces/piece-gitlab': [DashboardTileType.GITLAB_MR],

    // Project Management
    '@activepieces/piece-jira-cloud': [DashboardTileType.JIRA_BOARD],
    '@activepieces/piece-linear': [DashboardTileType.LINEAR_ISSUES],
    '@activepieces/piece-asana': [DashboardTileType.ASANA_TASKS],

    // Communication
    '@activepieces/piece-slack': [DashboardTileType.SLACK_MENTIONS],
    '@activepieces/piece-discord': [DashboardTileType.DISCORD_FEED],
    '@activepieces/piece-microsoft-teams': [DashboardTileType.TEAMS_MESSAGES],

    // CRM / Sales
    '@activepieces/piece-hubspot': [DashboardTileType.HUBSPOT_PIPELINE],
    '@activepieces/piece-salesforce': [DashboardTileType.SALESFORCE_DEALS],

    // Storage
    '@activepieces/piece-google-drive': [DashboardTileType.GOOGLE_DRIVE],
    '@activepieces/piece-onedrive': [DashboardTileType.ONEDRIVE_FILES],
    '@activepieces/piece-notion': [DashboardTileType.NOTION_PAGES],

    // Finance
    '@activepieces/piece-stripe': [DashboardTileType.STRIPE_REVENUE],
    '@activepieces/piece-quickbooks': [DashboardTileType.QUICKBOOKS_SUMMARY],

    // Ecommerce
    '@activepieces/piece-shopify': [DashboardTileType.SHOPIFY_ORDERS],

    // Support
    '@activepieces/piece-zendesk': [DashboardTileType.ZENDESK_TICKETS],

    // Email (already handled by EMAIL_SUMMARY, but also unlocks meeting prep)
    '@activepieces/piece-gmail': [DashboardTileType.MEETING_PREP, DashboardTileType.TEAM_PULSE],
    '@activepieces/piece-outlook': [DashboardTileType.MEETING_PREP, DashboardTileType.TEAM_PULSE],

    // Social (unified social feed)
    '@activepieces/piece-instagram': [DashboardTileType.SOCIAL_FEED],
    '@activepieces/piece-twitter': [DashboardTileType.SOCIAL_FEED],
    '@activepieces/piece-linkedin': [DashboardTileType.SOCIAL_FEED],
    '@activepieces/piece-facebook': [DashboardTileType.SOCIAL_FEED],
    '@activepieces/piece-tiktok': [DashboardTileType.SOCIAL_FEED],
    '@activepieces/piece-youtube': [DashboardTileType.SOCIAL_FEED],
}

/** Tile types that are fully frontend-rendered (no backend data fetch needed) */
export const FRONTEND_ONLY_TILES: DashboardTileType[] = [
    DashboardTileType.QUICK_ACTIONS,
    DashboardTileType.AI_CHAT,
    DashboardTileType.SANDBOX_WIDGET,
    DashboardTileType.FOCUS_TIMER,
    DashboardTileType.QUICK_NOTES,
    DashboardTileType.COUNTDOWN_TIMER,
    DashboardTileType.WORLD_CLOCK,
    DashboardTileType.EMBED_WIDGET,
]
