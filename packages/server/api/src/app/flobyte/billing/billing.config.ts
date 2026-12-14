import { AppSystemProp } from '@activepieces/server-shared'
import { AiCreditsAutoTopUpState, PlatformPlanWithOnlyLimits, TeamProjectsLimit } from '@activepieces/shared'
import { system } from '../../helper/system/system'

// Price IDs read from environment at startup — set AP_FLOBYTE_ACTIVE_FLOWS_PRICE_ID
// and AP_FLOBYTE_AI_CREDITS_PRICE_ID in .env (test) or production secrets (prod).
// These are only required when Stripe is configured; the server starts without them.
export const FLOBYTE_ACTIVE_FLOWS_PRICE_ID = system.get(AppSystemProp.FLOBYTE_ACTIVE_FLOWS_PRICE_ID) ?? ''
export const FLOBYTE_AI_CREDITS_PRICE_ID = system.get(AppSystemProp.FLOBYTE_AI_CREDITS_PRICE_ID) ?? ''
export const FLOBYTE_WEB_SEARCHES_PRICE_ID = system.get(AppSystemProp.FLOBYTE_WEB_SEARCHES_PRICE_ID) ?? ''
export const FLOBYTE_SMS_CREDITS_PRICE_ID = system.get(AppSystemProp.FLOBYTE_SMS_CREDITS_PRICE_ID) ?? ''
export const FLOBYTE_VOICE_MINUTES_PRICE_ID = system.get(AppSystemProp.FLOBYTE_VOICE_MINUTES_PRICE_ID) ?? ''
export const FLOBYTE_MEETING_MINUTES_PRICE_ID = system.get(AppSystemProp.FLOBYTE_MEETING_MINUTES_PRICE_ID) ?? ''
export const FLOBYTE_PHONE_NUMBERS_PRICE_ID = system.get(AppSystemProp.FLOBYTE_PHONE_NUMBERS_PRICE_ID) ?? ''
export const FLOBYTE_A2P_CAMPAIGN_MONTHLY_PRICE_ID = system.get(AppSystemProp.FLOBYTE_A2P_CAMPAIGN_MONTHLY_PRICE_ID) ?? ''
export const FLOBYTE_EXA_API_KEY = system.get(AppSystemProp.EXA_API_KEY) ?? ''

export const FLOBYTE_PRICING = {
    pricePerExtraActiveFlows: 5,   // $5 per extra flow
    creditCostPer1000: 1.5,         // $1.50 per 1,000 AI credits
    creditPerDollar: 667,            // Math.floor(1000 / 1.5)
    webSearchCostPer1000: 10,       // $10 per 1,000 web searches
    smsCreditsCostPer1000: 5,       // $5 per 1,000 SMS credits
    voiceMinutesCostPer100: 8,      // $8 per 100 voice minutes
    meetingMinutesCostPer100: 5,    // $5 per 100 meeting minutes ($0.05/min)
    phoneNumberMonthlyCost: 3,      // $3/month per phone number
    // A2P 10DLC fees (brand registration, campaign vetting, campaign
    // monthly) now live in the `chargeable_action` table — admin-editable
    // at /platform/setup/pricing. Read from
    // chargeableActionService(log).getBySlug(ChargeableActionSlug.A2P_*)
    // wherever a price is needed. They were previously hardcoded here,
    // which drifted from what the UI advertised in
    // CostConfirmDialog.
    sandboxHourCost: 0.10,           // $0.10 per sandbox hour overage
}

export const FLOBYTE_FREE_PLAN: PlatformPlanWithOnlyLimits = {
    plan: 'free',
    activeFlowsLimit: 5,
    projectsLimit: 1,
    includedAiCredits: 100,
    includedWebSearches: 50,
    webSearchesUsedThisMonth: 0,
    agentsLimit: 2,
    chatbotsLimit: 1,
    knowledgeBaseDocumentsLimit: 10,
    scheduledTasksLimit: 3,
    channelsLimit: 1,
    mcpToolsLimit: 5,
    usersLimit: 3,
    aiCreditsAutoTopUpState: AiCreditsAutoTopUpState.DISABLED,
    tablesEnabled: true,
    commerceEnabled: true,
    analyticsEnabled: false,
    auditLogEnabled: false,
    embeddingEnabled: false,
    globalConnectionsEnabled: false,
    managePiecesEnabled: false,
    manageTemplatesEnabled: false,
    customAppearanceEnabled: false,
    customDomainsEnabled: false,
    projectRolesEnabled: false,
    apiKeysEnabled: false,
    ssoEnabled: false,
    mfaEnabled: false,
    ipAllowlistEnabled: false,
    gdprComplianceEnabled: false,
    customRolesEnabled: false,
    eventStreamingEnabled: false,
    environmentsEnabled: false,
    showPoweredBy: true,
    teamProjectsLimit: TeamProjectsLimit.NONE,
    knowledgeBaseEnabled: true,
    mcpEnabled: true,
    agentsEnabled: true,
    chatbotsEnabled: true,
    forgeEnabled: false,
    managedOAuthEnabled: false,
    forgeSandboxesLimit: null,
    includedSandboxHours: 0,
    sandboxHoursUsedThisMonth: 0,
    phoneNumbersLimit: 0,
    includedSmsCredits: 0,
    smsCreditsUsedThisMonth: 0,
    includedVoiceMinutes: 0,
    voiceMinutesUsedThisMonth: 0,
    includedMeetingMinutes: 0,
    meetingMinutesUsedThisMonth: 0,
    includedMcpLlmCredits: 50,
    mcpLlmCreditsUsedThisMonth: 0,
}

// Used for the community (self-hosted open-source) edition — no paid features enabled.
export const COMMUNITY_EDITION_PLAN: PlatformPlanWithOnlyLimits = {
    plan: undefined,
    activeFlowsLimit: null,
    projectsLimit: null,
    includedAiCredits: 0,
    includedWebSearches: 0,
    webSearchesUsedThisMonth: 0,
    agentsLimit: null,
    chatbotsLimit: null,
    knowledgeBaseDocumentsLimit: null,
    scheduledTasksLimit: null,
    channelsLimit: null,
    mcpToolsLimit: null,
    usersLimit: null,
    aiCreditsAutoTopUpState: AiCreditsAutoTopUpState.DISABLED,
    tablesEnabled: true,
    commerceEnabled: true,
    analyticsEnabled: false,
    auditLogEnabled: false,
    embeddingEnabled: false,
    globalConnectionsEnabled: false,
    managePiecesEnabled: false,
    manageTemplatesEnabled: false,
    customAppearanceEnabled: false,
    customDomainsEnabled: false,
    projectRolesEnabled: false,
    apiKeysEnabled: false,
    ssoEnabled: false,
    mfaEnabled: false,
    ipAllowlistEnabled: false,
    gdprComplianceEnabled: false,
    customRolesEnabled: false,
    eventStreamingEnabled: false,
    environmentsEnabled: false,
    showPoweredBy: true,
    teamProjectsLimit: TeamProjectsLimit.NONE,
    knowledgeBaseEnabled: true,
    mcpEnabled: true,
    agentsEnabled: true,
    chatbotsEnabled: true,
    forgeEnabled: false,
    managedOAuthEnabled: false,
    forgeSandboxesLimit: null,
    includedSandboxHours: 0,
    sandboxHoursUsedThisMonth: 0,
    phoneNumbersLimit: null,
    includedSmsCredits: 0,
    smsCreditsUsedThisMonth: 0,
    includedVoiceMinutes: 0,
    voiceMinutesUsedThisMonth: 0,
    includedMeetingMinutes: 0,
    meetingMinutesUsedThisMonth: 0,
    includedMcpLlmCredits: 0,
    mcpLlmCreditsUsedThisMonth: 0,
}

export const FLOBYTE_STANDARD_PLAN: PlatformPlanWithOnlyLimits = {
    plan: 'standard',
    activeFlowsLimit: 10,
    projectsLimit: 1,
    includedAiCredits: 200,
    includedWebSearches: 200,
    webSearchesUsedThisMonth: 0,
    agentsLimit: 10,
    chatbotsLimit: 5,
    knowledgeBaseDocumentsLimit: 100,
    scheduledTasksLimit: 20,
    channelsLimit: 5,
    mcpToolsLimit: 20,
    usersLimit: 10,
    aiCreditsAutoTopUpState: AiCreditsAutoTopUpState.DISABLED,
    tablesEnabled: true,
    commerceEnabled: true,
    analyticsEnabled: true,
    auditLogEnabled: false,
    embeddingEnabled: false,
    globalConnectionsEnabled: false,
    managePiecesEnabled: false,
    manageTemplatesEnabled: false,
    customAppearanceEnabled: false,
    customDomainsEnabled: false,
    projectRolesEnabled: false,
    apiKeysEnabled: false,
    ssoEnabled: false,
    mfaEnabled: false,
    ipAllowlistEnabled: false,
    gdprComplianceEnabled: false,
    customRolesEnabled: false,
    eventStreamingEnabled: false,
    environmentsEnabled: false,
    showPoweredBy: false,
    teamProjectsLimit: TeamProjectsLimit.ONE,
    knowledgeBaseEnabled: true,
    mcpEnabled: true,
    agentsEnabled: true,
    chatbotsEnabled: true,
    forgeEnabled: true,
    managedOAuthEnabled: true,
    forgeSandboxesLimit: 3,
    includedSandboxHours: 50,
    sandboxHoursUsedThisMonth: 0,
    phoneNumbersLimit: 5,
    includedSmsCredits: 500,
    smsCreditsUsedThisMonth: 0,
    includedVoiceMinutes: 100,
    voiceMinutesUsedThisMonth: 0,
    includedMeetingMinutes: 60,
    meetingMinutesUsedThisMonth: 0,
    includedMcpLlmCredits: 500,
    mcpLlmCreditsUsedThisMonth: 0,
}
