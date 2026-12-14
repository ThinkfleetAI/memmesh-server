import { VoiceProvider } from '../chatbot/chatbot'
import { McpServiceCategory } from '../mcp-services/mcp-built-in-service'
import { EditionManifest } from './edition-manifest'
import {
    EditionCompliance,
    EditionOnboardingStepKind,
    EditionSlug,
} from './edition-types'

const GROWTH_OS: EditionManifest = {
    slug: EditionSlug.GROWTH_OS,
    parentSlug: null,
    displayName: 'Growth Edition',
    description: 'SMB operations bundle — AI Receptionist, Reputation Autopilot, and Customer Reactivation for owner-operated businesses.',
    domain: 'skuflow.ai',
    aliasDomains: ['www.skuflow.ai', 'app.skuflow.ai'],
    branding: {
        productName: 'Example Co',
        tagline: 'Growth Edition for owner-operated businesses',
        logoLightUrl: '/brand/skuflow/logo-light.svg',
        logoDarkUrl: '/brand/skuflow/logo-dark.svg',
        faviconUrl: '/brand/skuflow/favicon.ico',
        primaryColor: '#0F172A',
        accentColor: '#22C55E',
        emailSenderName: 'Example Co',
        emailSenderAddress: 'hello@skuflow.ai',
        supportEmail: 'support@skuflow.ai',
        marketingUrl: 'https://skuflow.ai',
    },
    enabledPacks: [
        McpServiceCategory.EMAIL,
        McpServiceCategory.SMS,
        McpServiceCategory.VOICE,
        McpServiceCategory.CALENDAR,
        McpServiceCategory.CRM,
        McpServiceCategory.REVIEWS,
        McpServiceCategory.MESSAGING,
        McpServiceCategory.MARKETING,
    ],
    defaultPersonas: ['receptionist', 'review-manager', 'reactivation-specialist'],
    locationHierarchy: {
        enabled: true,
        required: false,
        levels: [
            { key: 'company', label: 'Company', pluralLabel: 'Companies' },
            { key: 'location', label: 'Location', pluralLabel: 'Locations' },
        ],
    },
    onboardingFlow: [
        { kind: EditionOnboardingStepKind.PROFILE, title: 'Tell us about you', description: null, required: true, customId: null },
        { kind: EditionOnboardingStepKind.BUSINESS_INFO, title: 'Your business', description: 'Industry, locations, hours.', required: true, customId: null },
        { kind: EditionOnboardingStepKind.CONNECT_CHANNELS, title: 'Connect your channels', description: 'Phone, SMS, email, calendar.', required: true, customId: null },
        { kind: EditionOnboardingStepKind.SELECT_PERSONAS, title: 'Pick your AI team', description: 'Start with the Receptionist.', required: true, customId: null },
        { kind: EditionOnboardingStepKind.TEST_RUN, title: 'Test run', description: 'Make a test call or send a test request.', required: false, customId: null },
    ],
    pricingPlans: [
        {
            id: 'growth-os-flat',
            name: 'Growth Edition',
            monthlyUsd: 499,
            blurb: 'Everything you need to recover missed calls, grow reviews, and reactivate customers.',
            features: [
                'AI Receptionist (voice + SMS missed-call recapture)',
                'Reputation Autopilot',
                'Customer Reactivation cadences',
                'Up to 3 locations included',
                'Usage overages billed per-use',
            ],
            usageOverages: true,
            popular: true,
            planDefinitionId: null,
            planDefinitionName: 'Growth Edition',
        },
    ],
    dashboardWidgets: [
        { id: 'calls-recovered', title: '$ Calls Recovered', blurb: 'Revenue rescued from missed-call recapture via SMS + AI Receptionist.' },
        { id: 'reviews-gained', title: 'Reviews Gained', blurb: 'New 4- and 5-star reviews triggered by Reputation Autopilot.' },
        { id: 'rating-delta', title: 'Rating Delta', blurb: 'Average star-rating change across connected review platforms.' },
        { id: 'customers-reactivated', title: '$ Customers Reactivated', blurb: 'Revenue from lapsed-customer win-back cadences.' },
    ],
    compliance: [EditionCompliance.SOC2],
    defaultVoiceConfig: {
        provider: VoiceProvider.ELEVENLABS,
        voiceId: '21m00Tcm4TlvDq8ikWAM',
        speed: 1.0,
        language: 'en',
    },
    defaultGreeting: 'Hi, thanks for calling. How can I help?',
}

const PRINT_SHOP: EditionManifest = {
    ...GROWTH_OS,
    slug: EditionSlug.PRINT_SHOP,
    parentSlug: EditionSlug.GROWTH_OS,
    displayName: 'Print Shop Edition',
    description: 'Growth Edition with a Print Shop pack — quote builder, vendor catalog, production pipeline, mockup approvals.',
    domain: 'printshop.skuflow.ai',
    aliasDomains: ['print.skuflow.ai'],
    branding: {
        ...GROWTH_OS.branding,
        productName: 'Print Shop',
        tagline: 'Run your print shop on AI',
    },
    enabledPacks: [
        ...GROWTH_OS.enabledPacks,
        McpServiceCategory.ECOMMERCE,
        McpServiceCategory.DOCUMENTS,
        McpServiceCategory.PDF,
    ],
    defaultPersonas: [
        ...GROWTH_OS.defaultPersonas,
        'quote-builder',
        'production-coordinator',
        'mockup-approver',
    ],
    onboardingFlow: [
        ...GROWTH_OS.onboardingFlow,
        {
            kind: EditionOnboardingStepKind.CUSTOM,
            title: 'Connect your vendors',
            description: 'S&S Activewear, SanMar, AlphaBroder — pick what you use.',
            required: false,
            customId: 'print-shop/connect-vendors',
        },
        {
            kind: EditionOnboardingStepKind.CUSTOM,
            title: 'Set up production stations',
            description: 'Name your press stations so the production board matches your floor.',
            required: false,
            customId: 'print-shop/production-stations',
        },
    ],
    pricingPlans: [
        {
            id: 'print-shop-flat',
            name: 'Print Shop',
            monthlyUsd: 799,
            blurb: 'Everything in Growth Edition, plus the Print Shop pack: quotes, vendor catalog, production pipeline.',
            features: [
                'Growth Edition (Receptionist, Reputation, Reactivation)',
                'Quote builder with live vendor pricing',
                'Production pipeline + mockup approvals',
                'Unlimited stations',
                'Usage overages billed per-use',
            ],
            usageOverages: true,
            popular: true,
            planDefinitionId: null,
            planDefinitionName: 'Print Shop',
        },
    ],
    dashboardWidgets: [
        { id: 'quotes-open', title: 'Open quotes', blurb: 'Quotes awaiting customer approval.' },
        { id: 'production-today', title: 'Jobs in production today', blurb: 'Jobs on the press board for today.' },
        { id: 'mockups-pending', title: 'Mockups pending approval', blurb: 'Mockups sent but not yet approved by the customer.' },
        ...GROWTH_OS.dashboardWidgets,
    ],
}

const INSURSTACK_PLACEHOLDER: EditionManifest = {
    slug: EditionSlug.INSURSTACK,
    parentSlug: null,
    displayName: 'Insurance Edition',
    description: 'Insurance agency operating system — placeholder manifest, owned by the Insurance session.',
    domain: 'insurstack.ai',
    aliasDomains: ['www.insurstack.ai', 'app.insurstack.ai'],
    branding: {
        productName: 'Insurance Edition',
        tagline: null,
        logoLightUrl: '/brand/insurstack/logo-light.svg',
        logoDarkUrl: '/brand/insurstack/logo-dark.svg',
        faviconUrl: '/brand/insurstack/favicon.ico',
        primaryColor: '#1E3A8A',
        accentColor: null,
        emailSenderName: 'Insurance Edition',
        emailSenderAddress: 'hello@insurstack.ai',
        supportEmail: 'support@insurstack.ai',
        marketingUrl: 'https://insurstack.ai',
    },
    enabledPacks: [McpServiceCategory.INSURANCE_FORMS, McpServiceCategory.POLICY_ANALYSIS],
    defaultPersonas: [],
    locationHierarchy: { enabled: true, required: true, levels: [
        { key: 'agency', label: 'Agency', pluralLabel: 'Agencies' },
        { key: 'branch', label: 'Branch', pluralLabel: 'Branches' },
    ] },
    onboardingFlow: [],
    pricingPlans: [],
    dashboardWidgets: [],
    compliance: [EditionCompliance.SOC2, EditionCompliance.GLBA],
    defaultVoiceConfig: null,
    defaultGreeting: null,
}


const WHISP_PLACEHOLDER: EditionManifest = {
    slug: EditionSlug.WHISP,
    parentSlug: null,
    displayName: 'Acme',
    description: 'Customer Activation Platform — placeholder manifest, owned by the Acme session.',
    domain: 'whisp.io',
    aliasDomains: ['www.whisp.io', 'app.whisp.io'],
    branding: {
        productName: 'Acme',
        tagline: null,
        logoLightUrl: '/brand/whisp/logo-light.svg',
        logoDarkUrl: '/brand/whisp/logo-dark.svg',
        faviconUrl: '/brand/whisp/favicon.ico',
        primaryColor: '#7C3AED',
        accentColor: null,
        emailSenderName: 'Acme',
        emailSenderAddress: 'hello@whisp.io',
        supportEmail: 'support@whisp.io',
        marketingUrl: 'https://whisp.io',
    },
    enabledPacks: [],
    defaultPersonas: [],
    locationHierarchy: { enabled: false, required: false, levels: [] },
    onboardingFlow: [],
    pricingPlans: [],
    dashboardWidgets: [],
    compliance: [EditionCompliance.SOC2],
    defaultVoiceConfig: null,
    defaultGreeting: null,
}

const THINKFLEET: EditionManifest = {
    slug: EditionSlug.THINKFLEET,
    parentSlug: null,
    displayName: 'ThinkFleet',
    description: 'ThinkFleet platform — default edition for the primary app domains (app.thinkfleet.ai, qa-app.thinkfleet.ai). Vertical editions override branding via super-admin.',
    domain: 'app.thinkfleet.ai',
    aliasDomains: [
        'qa-app.thinkfleet.ai',
        'thinkfleet.ai',
        'www.thinkfleet.ai',
        'qa.thinkfleet.ai',
    ],
    branding: {
        productName: 'ThinkFleet',
        tagline: null,
        logoLightUrl: '/logo-full.png',
        logoDarkUrl: '/logo-icon.png',
        faviconUrl: '/favicon.png',
        primaryColor: '#3875C8',
        accentColor: '#E0EBF7',
        emailSenderName: 'ThinkFleet',
        emailSenderAddress: 'hello@thinkfleet.ai',
        supportEmail: 'support@thinkfleet.ai',
        marketingUrl: 'https://thinkfleet.ai',
    },
    enabledPacks: [],
    defaultPersonas: [],
    locationHierarchy: {
        enabled: true,
        required: false,
        levels: [
            { key: 'organization', label: 'Organization', pluralLabel: 'Organizations' },
            { key: 'location', label: 'Location', pluralLabel: 'Locations' },
        ],
    },
    onboardingFlow: [],
    pricingPlans: [],
    dashboardWidgets: [],
    compliance: [EditionCompliance.SOC2],
    defaultVoiceConfig: null,
    defaultGreeting: null,
}

export const DEFAULT_EDITION_SLUG = EditionSlug.THINKFLEET

export const BUILT_IN_EDITIONS: readonly EditionManifest[] = [
    THINKFLEET,
    GROWTH_OS,
    PRINT_SHOP,
    INSURSTACK_PLACEHOLDER,
    WHISP_PLACEHOLDER,
]

function normalizeHost(host: string): string {
    return host.trim().toLowerCase().replace(/:\d+$/, '')
}

export function findEditionByDomain(host: string): EditionManifest | null {
    const h = normalizeHost(host)
    if (h.length === 0) return null
    for (const edition of BUILT_IN_EDITIONS) {
        if (normalizeHost(edition.domain) === h) return edition
        if (edition.aliasDomains.some((alias) => normalizeHost(alias) === h)) return edition
    }
    return null
}

export function findEditionBySlug(slug: EditionSlug): EditionManifest | null {
    return BUILT_IN_EDITIONS.find((e) => e.slug === slug) ?? null
}

export function getDefaultEdition(): EditionManifest {
    const edition = findEditionBySlug(DEFAULT_EDITION_SLUG)
    if (edition === null) {
        throw new Error(`Default edition "${DEFAULT_EDITION_SLUG}" not found in registry`)
    }
    return edition
}

export function resolveEditionForHost(host: string | undefined | null): EditionManifest {
    if (host == null || host.length === 0) return getDefaultEdition()
    return findEditionByDomain(host) ?? getDefaultEdition()
}
