import { TeamProjectsLimit } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { BaseColumnSchemaPart } from '../../database/database-common'

export type FloBytePlanDefinition = {
    id: string
    created: string
    updated: string
    name: string
    description: string | null
    stripeMonthlyPriceId: string | null
    stripeYearlyPriceId: string | null
    isActive: boolean
    isDefault: boolean
    sortOrder: number
    // Limits
    activeFlowsLimit: number | null
    projectsLimit: number | null
    includedAiCredits: number
    includedWebSearches: number
    teamProjectsLimit: TeamProjectsLimit
    agentsLimit: number | null
    chatbotsLimit: number | null
    knowledgeBaseDocumentsLimit: number | null
    scheduledTasksLimit: number | null
    channelsLimit: number | null
    mcpToolsLimit: number | null
    usersLimit: number | null
    // Feature flags
    showPoweredBy: boolean
    analyticsEnabled: boolean
    auditLogEnabled: boolean
    embeddingEnabled: boolean
    globalConnectionsEnabled: boolean
    managePiecesEnabled: boolean
    manageTemplatesEnabled: boolean
    customAppearanceEnabled: boolean
    customDomainsEnabled: boolean
    projectRolesEnabled: boolean
    apiKeysEnabled: boolean
    ssoEnabled: boolean
    mfaEnabled: boolean
    ipAllowlistEnabled: boolean
    gdprComplianceEnabled: boolean
    customRolesEnabled: boolean
    eventStreamingEnabled: boolean
    environmentsEnabled: boolean
    tablesEnabled: boolean
    commerceEnabled: boolean
    knowledgeBaseEnabled: boolean
    mcpEnabled: boolean
    agentsEnabled: boolean
    chatbotsEnabled: boolean
    forgeEnabled: boolean
    managedOAuthEnabled: boolean
    forgeSandboxesLimit: number | null
    includedSandboxHours: number
    // Org chart safety limits — null = use hardcoded defaults
    orgChartMaxDepth: number | null
    orgChartMaxPositionsPerProject: number | null
    orgChartMaxDirectReportsPerManager: number | null
    orgChartMaxLayerWidth: number | null
    phoneNumbersLimit: number | null
    includedSmsCredits: number
    includedEmailCredits: number
    includedVoiceMinutes: number
    includedMeetingMinutes: number
    // Billing mode
    billingMode: string // 'monthly' | 'usage_based' | 'hybrid'
    includedUsageCents: number
    // Product bundles — each product can be sold independently
    productFlowsEnabled: boolean
    productChatbotsEnabled: boolean
    productAgentsEnabled: boolean
    productGovernanceEnabled: boolean
    productSandboxEnabled: boolean
    // Trial
    trialDays: number
    // Marketing / pricing display
    contactUsForPricing: boolean
    monthlyPrice: string | null
    yearlyPrice: string | null
    featuresDescription: string | null
    enabledProducts: string[]
}

export const FloBytePlanDefinitionEntity = new EntitySchema<FloBytePlanDefinition>({
    name: 'flobyte_plan_definition',
    columns: {
        ...BaseColumnSchemaPart,
        name: {
            type: String,
        },
        description: {
            type: String,
            nullable: true,
        },
        stripeMonthlyPriceId: {
            type: String,
            nullable: true,
        },
        stripeYearlyPriceId: {
            type: String,
            nullable: true,
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        isDefault: {
            type: Boolean,
            default: false,
        },
        sortOrder: {
            type: Number,
            default: 0,
        },
        billingMode: {
            type: String,
            default: "'monthly'",
        },
        includedUsageCents: {
            type: Number,
            default: 0,
        },
        productFlowsEnabled: {
            type: Boolean,
            default: true,
        },
        productChatbotsEnabled: {
            type: Boolean,
            default: false,
        },
        productAgentsEnabled: {
            type: Boolean,
            default: false,
        },
        productGovernanceEnabled: {
            type: Boolean,
            default: false,
        },
        productSandboxEnabled: {
            type: Boolean,
            default: false,
        },
        activeFlowsLimit: {
            type: Number,
            nullable: true,
        },
        projectsLimit: {
            type: Number,
            nullable: true,
        },
        includedAiCredits: {
            type: Number,
            default: 0,
        },
        includedWebSearches: {
            type: Number,
            default: 50,
        },
        teamProjectsLimit: {
            type: String,
            default: 'NONE',
        },
        agentsLimit: {
            type: Number,
            nullable: true,
        },
        chatbotsLimit: {
            type: Number,
            nullable: true,
        },
        knowledgeBaseDocumentsLimit: {
            type: Number,
            nullable: true,
        },
        scheduledTasksLimit: {
            type: Number,
            nullable: true,
        },
        channelsLimit: {
            type: Number,
            nullable: true,
        },
        mcpToolsLimit: {
            type: Number,
            nullable: true,
        },
        usersLimit: {
            type: Number,
            nullable: true,
        },
        showPoweredBy: {
            type: Boolean,
            default: true,
        },
        analyticsEnabled: {
            type: Boolean,
            default: false,
        },
        auditLogEnabled: {
            type: Boolean,
            default: false,
        },
        embeddingEnabled: {
            type: Boolean,
            default: false,
        },
        globalConnectionsEnabled: {
            type: Boolean,
            default: false,
        },
        managePiecesEnabled: {
            type: Boolean,
            default: false,
        },
        manageTemplatesEnabled: {
            type: Boolean,
            default: false,
        },
        customAppearanceEnabled: {
            type: Boolean,
            default: false,
        },
        customDomainsEnabled: {
            type: Boolean,
            default: false,
        },
        projectRolesEnabled: {
            type: Boolean,
            default: false,
        },
        apiKeysEnabled: {
            type: Boolean,
            default: false,
        },
        ssoEnabled: {
            type: Boolean,
            default: false,
        },
        mfaEnabled: {
            type: Boolean,
            default: false,
            nullable: true,
        },
        ipAllowlistEnabled: {
            type: Boolean,
            default: false,
            nullable: true,
        },
        gdprComplianceEnabled: {
            type: Boolean,
            default: false,
            nullable: true,
        },
        customRolesEnabled: {
            type: Boolean,
            default: false,
        },
        eventStreamingEnabled: {
            type: Boolean,
            default: false,
        },
        environmentsEnabled: {
            type: Boolean,
            default: false,
        },
        tablesEnabled: {
            type: Boolean,
            default: true,
        },
        commerceEnabled: {
            type: Boolean,
            default: true,
        },
        knowledgeBaseEnabled: {
            type: Boolean,
            default: false,
        },
        mcpEnabled: {
            type: Boolean,
            default: false,
        },
        agentsEnabled: {
            type: Boolean,
            default: false,
        },
        chatbotsEnabled: {
            type: Boolean,
            default: false,
        },
        forgeEnabled: {
            type: Boolean,
            default: false,
        },
        managedOAuthEnabled: {
            type: Boolean,
            default: false,
        },
        forgeSandboxesLimit: {
            type: Number,
            nullable: true,
        },
        includedSandboxHours: {
            type: Number,
            default: 0,
        },
        orgChartMaxDepth: {
            type: Number,
            nullable: true,
        },
        orgChartMaxPositionsPerProject: {
            type: Number,
            nullable: true,
        },
        orgChartMaxDirectReportsPerManager: {
            type: Number,
            nullable: true,
        },
        orgChartMaxLayerWidth: {
            type: Number,
            nullable: true,
        },
        phoneNumbersLimit: {
            type: Number,
            nullable: true,
        },
        includedSmsCredits: {
            type: Number,
            default: 0,
        },
        includedEmailCredits: {
            type: Number,
            default: 0,
        },
        includedVoiceMinutes: {
            type: Number,
            default: 0,
        },
        includedMeetingMinutes: {
            type: Number,
            default: 0,
        },
        trialDays: {
            type: Number,
            default: 0,
        },
        contactUsForPricing: {
            type: Boolean,
            default: false,
        },
        monthlyPrice: {
            type: String,
            nullable: true,
        },
        yearlyPrice: {
            type: String,
            nullable: true,
        },
        featuresDescription: {
            type: String,
            nullable: true,
        },
        enabledProducts: {
            type: 'jsonb',
            nullable: false,
            default: '\'[]\'',
        },
    },
})
