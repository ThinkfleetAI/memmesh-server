import { Platform, PlatformPlan } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export type FloBytePlatformPlanSchema = PlatformPlan & {
    platform: Platform
}

export const FloBytePlatformPlanEntity = new EntitySchema<FloBytePlatformPlanSchema>({
    name: 'flobyte_platform_plan',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: ApIdSchema,
        plan: {
            type: String,
            nullable: true,
        },
        billingMode: {
            type: String,
            default: "'monthly'",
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
        includedAiCredits: {
            type: Number,
        },
        includedWebSearches: {
            type: Number,
            default: 50,
        },
        webSearchesUsedThisMonth: {
            type: Number,
            default: 0,
        },
        lastWebSearchResetDate: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        aiCreditsAutoTopUpCreditsToAdd: {
            type: Number,
            nullable: true,
        },
        lastFreeAiCreditsRenewalDate: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        maxAutoTopUpCreditsMonthly: {
            type: Number,
            nullable: true,
        },
        aiCreditsAutoTopUpThreshold: {
            type: Number,
            nullable: true,
        },
        aiCreditsAutoTopUpState: {
            type: String,
        },
        stripeSubscriptionStartDate: {
            type: Number,
            nullable: true,
        },
        stripeSubscriptionEndDate: {
            type: Number,
            nullable: true,
        },
        stripeSubscriptionCancelDate: {
            type: Number,
            nullable: true,
        },
        environmentsEnabled: {
            type: Boolean,
        },
        analyticsEnabled: {
            type: Boolean,
        },
        showPoweredBy: {
            type: Boolean,
        },
        auditLogEnabled: {
            type: Boolean,
        },
        embeddingEnabled: {
            type: Boolean,
        },
        managePiecesEnabled: {
            type: Boolean,
        },
        manageTemplatesEnabled: {
            type: Boolean,
        },
        customAppearanceEnabled: {
            type: Boolean,
        },
        teamProjectsLimit: {
            type: String,
        },
        projectRolesEnabled: {
            type: Boolean,
        },
        customDomainsEnabled: {
            type: Boolean,
        },
        globalConnectionsEnabled: {
            type: Boolean,
        },
        customRolesEnabled: {
            type: Boolean,
        },
        apiKeysEnabled: {
            type: Boolean,
        },
        ssoEnabled: {
            type: Boolean,
        },
        mfaEnabled: {
            type: Boolean,
            nullable: true,
        },
        ipAllowlistEnabled: {
            type: Boolean,
            nullable: true,
        },
        gdprComplianceEnabled: {
            type: Boolean,
            nullable: true,
        },
        licenseKey: {
            type: String,
            nullable: true,
        },
        licenseExpiresAt: {
            type: String,
            nullable: true,
        },
        stripeCustomerId: {
            type: String,
            nullable: true,
        },
        stripeSubscriptionId: {
            type: String,
            nullable: true,
        },
        stripeSubscriptionStatus: {
            type: String,
            nullable: true,
        },
        // Map of meter name → Stripe subscription_item_id for usage-based
        // metered billing (voice_minutes, chatbot_messages, etc).
        // Empty/missing entry = metering inactive for that meter, calls no-op.
        stripeMeterSubscriptionItems: {
            type: 'jsonb',
            nullable: true,
        },
        // Stripe Identity verification gate for outbound calling.
        // identityVerifiedAt set = verified; null = not verified or pending.
        identityVerifiedAt: {
            type: 'timestamp with time zone',
            nullable: true,
        },
        identityVerificationSessionId: {
            type: String,
            length: 255,
            nullable: true,
        },
        projectsLimit: {
            type: Number,
            nullable: true,
        },
        tablesEnabled: {
            type: Boolean,
        },
        commerceEnabled: {
            type: Boolean,
        },
        activeFlowsLimit: {
            type: Number,
            nullable: true,
        },
        mcpToolsLimit: {
            type: Number,
            nullable: true,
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
        usersLimit: {
            type: Number,
            nullable: true,
        },
        eventStreamingEnabled: {
            type: Boolean,
        },
        knowledgeBaseEnabled: {
            type: Boolean,
        },
        mcpEnabled: {
            type: Boolean,
        },
        agentsEnabled: {
            type: Boolean,
        },
        chatbotsEnabled: {
            type: Boolean,
        },
        forgeEnabled: {
            type: Boolean,
        },
        managedOAuthEnabled: {
            type: Boolean,
        },
        forgeSandboxesLimit: {
            type: Number,
            nullable: true,
        },
        includedSandboxHours: {
            type: Number,
            default: 0,
        },
        sandboxHoursUsedThisMonth: {
            type: 'real',
            default: 0,
        },
        lastSandboxHoursResetDate: {
            type: String,
            nullable: true,
        },
        contactUsForPricing: {
            type: Boolean,
            default: false,
        },
        trialStartDate: {
            type: String,
            nullable: true,
        },
        trialEndDate: {
            type: String,
            nullable: true,
        },
        dedicatedWorkers: {
            type: 'jsonb',
            nullable: true,
        },
        // Org chart safety limits (per-platform). Defaults match the
        // hardcoded constants in org-chart-service.ts at the time of
        // migration. Set to NULL to fall back to those constants.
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
        // Telephony
        twilioSubaccountSid: {
            type: String,
            nullable: true,
        },
        twilioSubaccountAuthToken: {
            type: 'text',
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
        smsCreditsUsedThisMonth: {
            type: Number,
            default: 0,
        },
        lastSmsResetDate: {
            type: String,
            nullable: true,
        },
        includedVoiceMinutes: {
            type: Number,
            default: 0,
        },
        voiceMinutesUsedThisMonth: {
            type: Number,
            default: 0,
        },
        lastVoiceResetDate: {
            type: String,
            nullable: true,
        },
        includedMeetingMinutes: {
            type: Number,
            default: 0,
        },
        meetingMinutesUsedThisMonth: {
            type: Number,
            default: 0,
        },
        lastMeetingResetDate: {
            type: String,
            nullable: true,
        },
        includedMcpLlmCredits: {
            type: Number,
            default: 0,
        },
        mcpLlmCreditsUsedThisMonth: {
            type: Number,
            default: 0,
        },
        lastMcpLlmResetDate: {
            type: String,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_flobyte_platform_plan_platform_id',
            columns: ['platformId'],
            unique: true,
        },
    ],
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'platformId',
                foreignKeyConstraintName: 'fk_flobyte_platform_plan_platform_id',
            },
        },
    },
})
