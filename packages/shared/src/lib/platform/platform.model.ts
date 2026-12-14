import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable, NullableEnum } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { FederatedAuthnProviderConfig, FederatedAuthnProviderConfigWithoutSensitiveData } from '../federated-authn'

export type PlatformId = ApId

export enum PlatformIndustry {
    INSURANCE = 'INSURANCE',
    ENGINEERING = 'ENGINEERING',
    BUSINESS = 'BUSINESS',
    MARKETING = 'MARKETING',
    LEGAL = 'LEGAL',
    HEALTH = 'HEALTH',
}

export enum FilteredPieceBehavior {
    ALLOWED = 'ALLOWED',
    BLOCKED = 'BLOCKED',
}

export enum PlatformUsageMetric {
    AI_CREDITS = 'ai-credits',
    WEB_SEARCHES = 'web-searches',
    ACTIVE_FLOWS = 'active-flows',
    AGENTS = 'agents',
    CHATBOTS = 'chatbots',
    KNOWLEDGE_BASE_DOCUMENTS = 'knowledge-base-documents',
    SCHEDULED_TASKS = 'scheduled-tasks',
    CHANNELS = 'channels',
    MCP_TOOLS = 'mcp-tools',
    USERS = 'users',
    SANDBOXES = 'sandboxes',
    PHONE_NUMBERS = 'phone-numbers',
    SMS_CREDITS = 'sms-credits',
    VOICE_MINUTES = 'voice-minutes',
    MEETING_MINUTES = 'meeting-minutes',
    MCP_LLM_CREDITS = 'mcp-llm-credits',
    MEMORY_ITEMS = 'memory-items',
    MEMORY_SUBJECTS = 'memory-subjects',
    MEMORY_PREDICTIONS = 'memory-predictions',
    MEMORY_EVENTS_INGESTED = 'memory-events-ingested',
    MEMORY_ACTIVE_TRIGGERS = 'memory-active-triggers',
    MEMORY_MESH_ROUTER_CALLS = 'memory-mesh-router-calls',
    MEMORY_BRAIN_CALLS = 'memory-brain-calls',
    MEMORY_INFERENCE_UNITS = 'memory-inference-units',
}

export const PlatformUsage = Type.Object({
    totalAiCreditsUsed: Type.Number(),
    totalAiCreditsUsedThisMonth: Type.Number(),
    aiCreditsRemaining: Type.Number(),
    aiCreditsLimit: Type.Number(),
    webSearchesUsed: Type.Number(),
    webSearchesLimit: Type.Number(),
    webSearchesRemaining: Type.Number(),
    activeFlows: Type.Number(),
    agents: Type.Number(),
    chatbots: Type.Number(),
    knowledgeBaseDocuments: Type.Number(),
    scheduledTasks: Type.Number(),
    channels: Type.Number(),
    mcpTools: Type.Number(),
    users: Type.Number(),
    sandboxes: Type.Number(),
    phoneNumbers: Type.Number(),
    smsCreditsUsed: Type.Number(),
    smsCreditsLimit: Type.Number(),
    smsCreditsRemaining: Type.Number(),
    voiceMinutesUsed: Type.Number(),
    voiceMinutesLimit: Type.Number(),
    voiceMinutesRemaining: Type.Number(),
    sandboxHoursUsed: Type.Number(),
    sandboxHoursIncluded: Type.Number(),
    mcpLlmCreditsUsed: Type.Number(),
    mcpLlmCreditsLimit: Type.Number(),
    mcpLlmCreditsRemaining: Type.Number(),
    memoryItems: Type.Number(),
})

export type PlatformUsage = Static<typeof PlatformUsage>

export enum PlanName {
    STANDARD = 'standard',
    ENTERPRISE = 'enterprise',
    APPSUMO_ACTIVEPIECES_TIER1 = 'appsumo_activepieces_tier1',
    APPSUMO_ACTIVEPIECES_TIER2 = 'appsumo_activepieces_tier2',
    APPSUMO_ACTIVEPIECES_TIER3 = 'appsumo_activepieces_tier3',
    APPSUMO_ACTIVEPIECES_TIER4 = 'appsumo_activepieces_tier4',
    APPSUMO_ACTIVEPIECES_TIER5 = 'appsumo_activepieces_tier5',
    APPSUMO_ACTIVEPIECES_TIER6 = 'appsumo_activepieces_tier6',
}

export enum TeamProjectsLimit {
    NONE = 'NONE',
    ONE = 'ONE',
    UNLIMITED = 'UNLIMITED',
}

export enum AiCreditsAutoTopUpState {
    ENABLED = 'enabled',
    DISABLED = 'disabled',
}

export const PlatformPlan = Type.Object({
    ...BaseModelSchema,
    // TODO: We have to use the enum when we finalize the plan names
    plan: Type.Optional(Type.String()),
    platformId: Type.String(),
    // Billing mode and product bundles
    billingMode: Type.Optional(Type.String()), // 'monthly' | 'usage_based' | 'hybrid'
    productFlowsEnabled: Type.Optional(Type.Boolean()),
    productChatbotsEnabled: Type.Optional(Type.Boolean()),
    productAgentsEnabled: Type.Optional(Type.Boolean()),
    productGovernanceEnabled: Type.Optional(Type.Boolean()),
    productSandboxEnabled: Type.Optional(Type.Boolean()),

    includedAiCredits: Type.Number(),
    includedWebSearches: Type.Number(),
    webSearchesUsedThisMonth: Type.Number(),
    lastWebSearchResetDate: Type.Optional(Type.String()),
    lastFreeAiCreditsRenewalDate: Type.Optional(Type.String()),
    
    tablesEnabled: Type.Boolean(),
    eventStreamingEnabled: Type.Boolean(),
    /** Commerce hub — products / inventory / quotes / orders / addresses.
     *  Gates the entire `/v1/projects/:projectId/{products,inventory,
     *  customer-addresses,quotes,orders}` API surface and the public
     *  quote acceptance route. Hides Commerce sidebar group when false. */
    commerceEnabled: Type.Boolean(),
    aiCreditsAutoTopUpState: Type.Enum(AiCreditsAutoTopUpState),
    aiCreditsAutoTopUpThreshold: Type.Optional(Type.Number()),
    aiCreditsAutoTopUpCreditsToAdd: Type.Optional(Type.Number()),
    maxAutoTopUpCreditsMonthly: Nullable(Type.Number()),

    environmentsEnabled: Type.Boolean(),
    analyticsEnabled: Type.Boolean(),
    showPoweredBy: Type.Boolean(),
    auditLogEnabled: Type.Boolean(),
    embeddingEnabled: Type.Boolean(),
    managePiecesEnabled: Type.Boolean(),
    manageTemplatesEnabled: Type.Boolean(),
    customAppearanceEnabled: Type.Boolean(),
    teamProjectsLimit: Type.Enum(TeamProjectsLimit),
    projectRolesEnabled: Type.Boolean(),
    customDomainsEnabled: Type.Boolean(),
    globalConnectionsEnabled: Type.Boolean(),
    customRolesEnabled: Type.Boolean(),
    apiKeysEnabled: Type.Boolean(),
    ssoEnabled: Type.Boolean(),
    mfaEnabled: Type.Boolean(),
    ipAllowlistEnabled: Type.Boolean(),
    gdprComplianceEnabled: Type.Boolean(),
    knowledgeBaseEnabled: Type.Boolean(),
    mcpEnabled: Type.Boolean(),
    agentsEnabled: Type.Boolean(),
    chatbotsEnabled: Type.Boolean(),
    forgeEnabled: Type.Boolean(),
    managedOAuthEnabled: Type.Boolean(),
    contactUsForPricing: Type.Optional(Type.Boolean()),
    licenseKey: Type.Optional(Type.String()),
    licenseExpiresAt: Type.Optional(Type.String()),
    stripeCustomerId: Type.Optional(Type.String()),
    stripeSubscriptionId: Type.Optional(Type.String()),
    stripeSubscriptionStatus: Type.Optional(Type.String()),
    stripeSubscriptionStartDate: Type.Optional(Type.Number()),
    stripeSubscriptionEndDate: Type.Optional(Type.Number()),
    stripeSubscriptionCancelDate: Type.Optional(Type.Number()),
    // Stripe metering (usage-based billing) — map of meter name →
    // subscription_item_id for each metered price on the platform's
    // subscription. Empty/missing means metering inactive for that meter.
    stripeMeterSubscriptionItems: Type.Optional(Nullable(Type.Record(Type.String(), Type.String()))),
    // Stripe Identity verification gate (outbound calling). Verified
    // means the platform owner passed Stripe Identity KYC; null means
    // not verified or pending.
    identityVerifiedAt: Type.Optional(Nullable(Type.String())),
    identityVerificationSessionId: Type.Optional(Nullable(Type.String())),

    projectsLimit: Nullable(Type.Number()),
    activeFlowsLimit: Nullable(Type.Number()),
    mcpToolsLimit: Nullable(Type.Number()),
    agentsLimit: Nullable(Type.Number()),
    chatbotsLimit: Nullable(Type.Number()),
    knowledgeBaseDocumentsLimit: Nullable(Type.Number()),
    scheduledTasksLimit: Nullable(Type.Number()),
    channelsLimit: Nullable(Type.Number()),
    usersLimit: Nullable(Type.Number()),
    memoryItemsLimit: Nullable(Type.Number()),
    forgeSandboxesLimit: Nullable(Type.Number()),
    phoneNumbersLimit: Nullable(Type.Number()),
    includedSmsCredits: Type.Number(),
    smsCreditsUsedThisMonth: Type.Number(),
    lastSmsResetDate: Type.Optional(Type.String()),
    includedVoiceMinutes: Type.Number(),
    voiceMinutesUsedThisMonth: Type.Number(),
    lastVoiceResetDate: Type.Optional(Type.String()),
    includedMeetingMinutes: Type.Number(),
    meetingMinutesUsedThisMonth: Type.Number(),
    lastMeetingResetDate: Type.Optional(Type.String()),
    includedSandboxHours: Type.Number(),
    sandboxHoursUsedThisMonth: Type.Number(),
    lastSandboxHoursResetDate: Type.Optional(Type.String()),
    includedMcpLlmCredits: Type.Number(),
    mcpLlmCreditsUsedThisMonth: Type.Number(),
    lastMcpLlmResetDate: Type.Optional(Type.String()),
    twilioSubaccountSid: Type.Optional(Nullable(Type.String())),
    twilioSubaccountAuthToken: Type.Optional(Nullable(Type.String())),

    trialStartDate: Type.Optional(Nullable(Type.String())),
    trialEndDate: Type.Optional(Nullable(Type.String())),

    dedicatedWorkers: Nullable(Type.Object({
        trustedEnvironment: Type.Boolean(),
    })),

    // ── Org chart safety limits (per-platform) ──────────────────────
    // These cap autonomous goal decomposition to prevent runaway position
    // creation. See 2026-04 incident: 1759 positions spawned recursively
    // before manual intervention. All have sensible defaults that match
    // the previous hardcoded constants in org-chart-service.ts.
    orgChartMaxDepth: Type.Optional(Type.Number({ minimum: 1, maximum: 10 })),
    orgChartMaxPositionsPerProject: Type.Optional(Type.Number({ minimum: 1, maximum: 1000 })),
    orgChartMaxDirectReportsPerManager: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
    orgChartMaxLayerWidth: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
})
export type PlatformPlan = Static<typeof PlatformPlan>

export const PlatformPlanLimits = Type.Omit(PlatformPlan, ['id', 'platformId', 'created', 'updated'])
export type PlatformPlanLimits = Static<typeof PlatformPlanLimits>
export type PlatformPlanWithOnlyLimits = Omit<PlatformPlanLimits, 'stripeSubscriptionStartDate' | 'stripeSubscriptionEndDate' | 'stripeBillingCycle'>

export const Platform = Type.Object({
    ...BaseModelSchema,
    ownerId: ApId,
    name: Type.String(),
    primaryColor: Type.String(),
    logoIconUrl: Type.String(),
    fullLogoUrl: Type.String(),
    favIconUrl: Type.String(),
    /**
    * @deprecated Use projects filter instead.
    */
    filteredPieceNames: Type.Array(Type.String()),
    /**
    * @deprecated Use projects filter instead.
    */
    filteredPieceBehavior: Type.Enum(FilteredPieceBehavior),
    cloudAuthEnabled: Type.Boolean(),
    enforceAllowedAuthDomains: Type.Boolean(),
    allowedAuthDomains: Type.Array(Type.String()),
    federatedAuthProviders: FederatedAuthnProviderConfig,
    emailAuthEnabled: Type.Boolean(),
    pinnedPieces: Type.Array(Type.String()),
    industry: NullableEnum(Type.Enum(PlatformIndustry)),
    editionSlug: Nullable(Type.String()),
})
export type Platform = Static<typeof Platform>

export const PlatformWithoutSensitiveData = Type.Composite([Type.Object({
    federatedAuthProviders: Nullable(FederatedAuthnProviderConfigWithoutSensitiveData),
    plan: PlatformPlanLimits,
    usage: Type.Optional(PlatformUsage),
}), Type.Pick(Platform, [
    'id',
    'created',
    'updated',
    'ownerId',
    'name',
    'plan',
    'primaryColor',
    'logoIconUrl',
    'fullLogoUrl',
    'favIconUrl',
    'filteredPieceNames',
    'filteredPieceBehavior',
    'cloudAuthEnabled',
    'enforceAllowedAuthDomains',
    'allowedAuthDomains',
    'emailAuthEnabled',
    'pinnedPieces',
    'industry',
    'editionSlug',
])])
export type PlatformWithoutSensitiveData = Static<typeof PlatformWithoutSensitiveData>

export const PlatformBillingInformation = Type.Object({
    plan: PlatformPlan,
    usage: PlatformUsage,
    nextBillingDate: Type.Number(),
    nextBillingAmount: Type.Number(),
    cancelAt: Type.Optional(Type.Number()),
})
export type PlatformBillingInformation = Static<typeof PlatformBillingInformation>

