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
    teamProjectsLimit: string
    agentsLimit: number | null
    chatbotsLimit: number | null
    knowledgeBaseDocumentsLimit: number | null
    scheduledTasksLimit: number | null
    channelsLimit: number | null
    mcpToolsLimit: number | null
    usersLimit: number | null
    forgeSandboxesLimit: number | null
    includedSandboxHours: number
    /** Monthly email send quota included in the plan. Campaigns + ad-hoc
     *  flow sends both deplete this bucket; overage bills via chargeable-
     *  actions Stripe metering. */
    includedEmailCredits: number
    /** Monthly SMS segment quota. One SMS message can be 1-N billable
     *  segments (Twilio splits at the 160 GSM-7 char boundary). Tracking
     *  follows segment count, not message count. */
    includedSmsCredits: number
    /** Monthly voice-minute quota — outbound campaign calls + receptionist
     *  inbound minutes both meter against it. */
    includedVoiceMinutes: number
    /** Monthly meeting-minute quota — separate from voice campaigns,
     *  drives the AI receptionist scheduling + recap features. */
    includedMeetingMinutes: number
    // Org chart safety limits — null means "use the hardcoded fallback" (5/200/8/30)
    orgChartMaxDepth: number | null
    orgChartMaxPositionsPerProject: number | null
    orgChartMaxDirectReportsPerManager: number | null
    orgChartMaxLayerWidth: number | null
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
    customRolesEnabled: boolean
    eventStreamingEnabled: boolean
    environmentsEnabled: boolean
    tablesEnabled: boolean
    /** Commerce hub — products / inventory / quotes / orders / addresses. */
    commerceEnabled: boolean
    knowledgeBaseEnabled: boolean
    mcpEnabled: boolean
    agentsEnabled: boolean
    chatbotsEnabled: boolean
    forgeEnabled: boolean
    managedOAuthEnabled: boolean
    // Enterprise governance
    mfaEnabled: boolean
    ipAllowlistEnabled: boolean
    gdprComplianceEnabled: boolean
    // Trial
    trialDays: number
    // Marketing / pricing display
    contactUsForPricing: boolean
    monthlyPrice: string | null
    yearlyPrice: string | null
    featuresDescription: string | null
    // Product gating — which standalone apps / sub-products this plan unlocks.
    // Each entry matches a ProductId in @thinkfleet/ui-shared. Frontend
    // app switchers hide apps not present here; route guards block deep links.
    enabledProducts: string[]
}

export type CreateFloBytePlanDefinitionRequest = Omit<FloBytePlanDefinition, 'id' | 'created' | 'updated'>
export type UpdateFloBytePlanDefinitionRequest = Partial<CreateFloBytePlanDefinitionRequest>
