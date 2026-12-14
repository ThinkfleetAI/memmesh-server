import { apDayjs, AppSystemProp, getPlatformPlanNameKey } from '@activepieces/server-shared'
import { ActivepiecesError, AiCreditsAutoTopUpState, apId, ApEdition, ApEnvironment, ErrorCode, isNil, PlatformPlan, PlatformPlanLimits, PlatformUsage, PlatformUsageMetric, TeamProjectsLimit, UserWithMetaInformation } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { lagoBillingBridge } from './lago-billing-bridge.service'
import { AgentMemoryItemEntity } from '../../chatbot/agent-memory/agent-memory-item-entity'
import { KnowledgeBaseDocumentEntity } from '../../knowledge-base/knowledge-base-document.entity'
import { ScheduledTaskEntity } from '../../scheduled-task/scheduled-task-entity'
import { distributedLock, distributedStore } from '../../database/redis-connections'
import { system } from '../../helper/system/system'
import { platformService } from '../../platform/platform.service'
import { userService } from '../../user/user-service'
import { projectService } from '../../project/project-service'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { FloBytePlatformPlanEntity } from './billing.entity'
import { FLOBYTE_FREE_PLAN } from './billing.config'
import { floBytePlanDefinitionRepo } from './plan-definition.service'
import { floByteAiCreditsService } from './ai-credits.service'
import { floByteStripeService } from './stripe.service'
import { floByteMcpLlmCreditsService } from './mcp-llm-credits.service'

const kbDocumentRepo = repoFactory(KnowledgeBaseDocumentEntity)
const memoryItemRepo = repoFactory(AgentMemoryItemEntity)
const scheduledTaskRepo = repoFactory(ScheduledTaskEntity)

export const floBytePlanRepo = repoFactory(FloBytePlatformPlanEntity)

type UpdatePlatformBillingParams = {
    platformId: string
} & Partial<PlatformPlanLimits>

export const floByteBillingService = (log: FastifyBaseLogger) => ({

    async getOrCreateForPlatform(platformId: string): Promise<PlatformPlan> {
        const existing = await floBytePlanRepo().findOneBy({ platformId })
        if (!isNil(existing)) return existing

        return distributedLock(log).runExclusive({
            key: `flobyte_plan_${platformId}`,
            timeoutInSeconds: 60,
            fn: async () => {
                const existing = await floBytePlanRepo().findOneBy({ platformId })
                if (!isNil(existing)) return existing
                return createInitialPlan(platformId, log)
            },
        })
    },

    async getBillingDates(plan: PlatformPlan): Promise<{ startDate: number, endDate: number }> {
        const { stripeSubscriptionStartDate: startDate, stripeSubscriptionEndDate: endDate } = plan
        if (isNil(startDate) || isNil(endDate)) {
            return {
                startDate: apDayjs().startOf('month').unix(),
                endDate: apDayjs().endOf('month').unix(),
            }
        }
        return { startDate, endDate }
    },

    async update(params: UpdatePlatformBillingParams): Promise<PlatformPlan> {
        const { platformId, ...update } = params
        log.info({ platformId }, 'updating flobyte platform billing')

        const plan = await floByteBillingService(log).getOrCreateForPlatform(platformId)

        const normalized = Object.fromEntries(
            Object.entries(update).map(([k, v]) => [k, v === undefined ? null : v]),
        )

        const updated = await floBytePlanRepo().save({ ...plan, ...normalized })
        if (!isNil(updated.plan)) {
            await distributedStore.put(getPlatformPlanNameKey(platformId), updated.plan)
        }
        return updated
    },

    async getOrCreateSubscription(platformId: string, addonItems: { priceId: string, quantity: number }[]): Promise<string | null> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) return null

        if (!isNil(plan.stripeSubscriptionId)) return plan.stripeSubscriptionId

        if (isNil(plan.stripeCustomerId)) {
            log.warn({ platformId }, 'No Stripe customer — cannot auto-create subscription')
            return null
        }

        const stripe = floByteStripeService(log).getStripe()
        if (isNil(stripe)) return null

        const items = addonItems
            .filter(i => i.priceId && i.quantity > 0)
            .map(i => ({ price: i.priceId, quantity: i.quantity }))

        if (items.length === 0) return null

        const subscriptionId = await floByteStripeService(log).createAddonSubscription({
            customerId: plan.stripeCustomerId,
            platformId,
            items,
        })

        await floByteBillingService(log).update({
            platformId,
            stripeSubscriptionId: subscriptionId,
        })

        return subscriptionId
    },

    async getNextBillingAmount(params: { subscriptionId?: string }): Promise<number> {
        const stripe = floByteStripeService(log).getStripe()
        if (isNil(stripe) || isNil(params.subscriptionId)) return 0

        try {
            const upcoming = await stripe.invoices.createPreview({
                subscription: params.subscriptionId,
            })
            return upcoming.amount_due ? upcoming.amount_due / 100 : 0
        }
        catch {
            return 0
        }
    },

    async getUsage(platformId: string): Promise<PlatformUsage> {
        const projectIds = await projectService.getProjectIdsByPlatform(platformId)
        const projectFilter = projectIds.length > 0 ? { projectId: In(projectIds) } : { projectId: '__none__' }

        const [kbDocsCount, scheduledTasksCount, usersCount, aiCreditsUsage, mcpLlmUsage, memoryItemsCount] = await Promise.all([
            kbDocumentRepo().count({ where: projectFilter }),
            scheduledTaskRepo().count({ where: projectFilter }),
            userService.countByPlatformId(platformId),
            floByteAiCreditsService(log).getUsage(platformId),
            floByteMcpLlmCreditsService(log).getUsage(platformId),
            memoryItemRepo().count({ where: { platformId } }),
        ])

        return {
            activeFlows: 0,
            agents: 0,
            chatbots: 0,
            knowledgeBaseDocuments: kbDocsCount,
            scheduledTasks: scheduledTasksCount,
            channels: 0,
            mcpTools: 0,
            users: usersCount,
            sandboxes: 0,
            aiCreditsLimit: aiCreditsUsage.limit,
            aiCreditsRemaining: aiCreditsUsage.usageRemaining,
            totalAiCreditsUsed: aiCreditsUsage.usage,
            totalAiCreditsUsedThisMonth: aiCreditsUsage.usageMonthly,
            webSearchesUsed: 0,
            webSearchesLimit: 0,
            webSearchesRemaining: 0,
            phoneNumbers: 0,
            smsCreditsUsed: 0,
            smsCreditsLimit: 0,
            smsCreditsRemaining: 0,
            voiceMinutesUsed: 0,
            voiceMinutesLimit: 0,
            voiceMinutesRemaining: 0,
            sandboxHoursUsed: 0,
            sandboxHoursIncluded: 0,
            mcpLlmCreditsUsed: mcpLlmUsage.used,
            mcpLlmCreditsLimit: mcpLlmUsage.limit,
            mcpLlmCreditsRemaining: mcpLlmUsage.remaining,
            memoryItems: memoryItemsCount,
        }
    },

    async checkQuota(platformId: string, metric: PlatformUsageMetric): Promise<void> {
        const edition = system.getEdition()
        if (ApEdition.COMMUNITY === edition) return

        const plan = await floByteBillingService(system.globalLogger()).getOrCreateForPlatform(platformId)
        const usage = await floByteBillingService(log).getUsage(platformId)

        const limitMap: Record<string, { limit: number | null | undefined, current: number }> = {
            [PlatformUsageMetric.ACTIVE_FLOWS]: { limit: plan.activeFlowsLimit, current: usage.activeFlows },
            [PlatformUsageMetric.AGENTS]: { limit: plan.agentsLimit, current: usage.agents },
            [PlatformUsageMetric.CHATBOTS]: { limit: plan.chatbotsLimit, current: usage.chatbots },
            [PlatformUsageMetric.KNOWLEDGE_BASE_DOCUMENTS]: { limit: plan.knowledgeBaseDocumentsLimit, current: usage.knowledgeBaseDocuments },
            [PlatformUsageMetric.SCHEDULED_TASKS]: { limit: plan.scheduledTasksLimit, current: usage.scheduledTasks },
            [PlatformUsageMetric.CHANNELS]: { limit: plan.channelsLimit, current: usage.channels },
            [PlatformUsageMetric.MCP_TOOLS]: { limit: plan.mcpToolsLimit, current: usage.mcpTools },
            [PlatformUsageMetric.USERS]: { limit: plan.usersLimit, current: usage.users },
            [PlatformUsageMetric.SANDBOXES]: { limit: plan.forgeSandboxesLimit, current: usage.sandboxes },
            [PlatformUsageMetric.WEB_SEARCHES]: { limit: plan.includedWebSearches, current: usage.webSearchesUsed },
            [PlatformUsageMetric.PHONE_NUMBERS]: { limit: plan.phoneNumbersLimit, current: usage.phoneNumbers },
            [PlatformUsageMetric.SMS_CREDITS]: { limit: plan.includedSmsCredits, current: usage.smsCreditsUsed },
            [PlatformUsageMetric.VOICE_MINUTES]: { limit: plan.includedVoiceMinutes, current: usage.voiceMinutesUsed },
            [PlatformUsageMetric.MCP_LLM_CREDITS]: { limit: plan.includedMcpLlmCredits, current: usage.mcpLlmCreditsUsed },
            [PlatformUsageMetric.MEMORY_ITEMS]: { limit: plan.memoryItemsLimit, current: usage.memoryItems },
        }

        const check = limitMap[metric]
        if (check && !isNil(check.limit) && check.current >= check.limit) {
            throw new ActivepiecesError({
                code: ErrorCode.QUOTA_EXCEEDED,
                params: { metric },
            })
        }
    },

    async checkActiveFlowsExceededLimit(platformId: string, metric: PlatformUsageMetric): Promise<void> {
        return floByteBillingService(log).checkQuota(platformId, metric)
    },

    async isCloudNonEnterprisePlan(platformId: string): Promise<boolean> {
        const plan = await floByteBillingService(log).getOrCreateForPlatform(platformId)
        return !isNil(plan.plan) && plan.plan !== 'Enterprise'
    },
})

async function createInitialPlan(platformId: string, log: FastifyBaseLogger): Promise<PlatformPlan> {
    const platform = await platformService.getOneOrThrow(platformId)
    const user = await userService.getMetaInformation({ id: platform.ownerId })
    const stripeCustomerId = await createInitialCustomer(user, platformId, log)

    // Check for a default plan definition; fall back to hardcoded free plan
    const defaultPlanDef = await floBytePlanDefinitionRepo().findOneBy({ isDefault: true, isActive: true })
    const basePlan = defaultPlanDef ? {
        plan: defaultPlanDef.name,
        activeFlowsLimit: defaultPlanDef.activeFlowsLimit,
        projectsLimit: defaultPlanDef.projectsLimit,
        includedAiCredits: defaultPlanDef.includedAiCredits,
        includedWebSearches: defaultPlanDef.includedWebSearches,
        teamProjectsLimit: defaultPlanDef.teamProjectsLimit,
        agentsLimit: defaultPlanDef.agentsLimit,
        chatbotsLimit: defaultPlanDef.chatbotsLimit,
        knowledgeBaseDocumentsLimit: defaultPlanDef.knowledgeBaseDocumentsLimit,
        scheduledTasksLimit: defaultPlanDef.scheduledTasksLimit,
        channelsLimit: defaultPlanDef.channelsLimit,
        mcpToolsLimit: defaultPlanDef.mcpToolsLimit,
        usersLimit: defaultPlanDef.usersLimit,
        tablesEnabled: defaultPlanDef.tablesEnabled,
        commerceEnabled: defaultPlanDef.commerceEnabled,
        analyticsEnabled: defaultPlanDef.analyticsEnabled,
        auditLogEnabled: defaultPlanDef.auditLogEnabled,
        embeddingEnabled: defaultPlanDef.embeddingEnabled,
        globalConnectionsEnabled: defaultPlanDef.globalConnectionsEnabled,
        managePiecesEnabled: defaultPlanDef.managePiecesEnabled,
        manageTemplatesEnabled: defaultPlanDef.manageTemplatesEnabled,
        customAppearanceEnabled: defaultPlanDef.customAppearanceEnabled,
        customDomainsEnabled: defaultPlanDef.customDomainsEnabled,
        projectRolesEnabled: defaultPlanDef.projectRolesEnabled,
        apiKeysEnabled: defaultPlanDef.apiKeysEnabled,
        ssoEnabled: defaultPlanDef.ssoEnabled,
        mfaEnabled: defaultPlanDef.mfaEnabled,
        ipAllowlistEnabled: defaultPlanDef.ipAllowlistEnabled,
        gdprComplianceEnabled: defaultPlanDef.gdprComplianceEnabled,
        customRolesEnabled: defaultPlanDef.customRolesEnabled,
        eventStreamingEnabled: defaultPlanDef.eventStreamingEnabled,
        environmentsEnabled: defaultPlanDef.environmentsEnabled,
        showPoweredBy: defaultPlanDef.showPoweredBy,
        knowledgeBaseEnabled: defaultPlanDef.knowledgeBaseEnabled,
        mcpEnabled: defaultPlanDef.mcpEnabled,
        agentsEnabled: defaultPlanDef.agentsEnabled,
        chatbotsEnabled: defaultPlanDef.chatbotsEnabled,
        forgeEnabled: defaultPlanDef.forgeEnabled,
        managedOAuthEnabled: defaultPlanDef.managedOAuthEnabled ?? false,
        forgeSandboxesLimit: defaultPlanDef.forgeSandboxesLimit,
        contactUsForPricing: defaultPlanDef.contactUsForPricing,
        aiCreditsAutoTopUpState: AiCreditsAutoTopUpState.DISABLED,
        webSearchesUsedThisMonth: 0,
        phoneNumbersLimit: defaultPlanDef.phoneNumbersLimit ?? 0,
        includedSmsCredits: defaultPlanDef.includedSmsCredits ?? 0,
        smsCreditsUsedThisMonth: 0,
        includedVoiceMinutes: defaultPlanDef.includedVoiceMinutes ?? 0,
        voiceMinutesUsedThisMonth: 0,
        includedMeetingMinutes: defaultPlanDef.includedMeetingMinutes ?? 0,
        meetingMinutesUsedThisMonth: 0,
        includedSandboxHours: defaultPlanDef.includedSandboxHours ?? 0,
        sandboxHoursUsedThisMonth: 0,
        includedMcpLlmCredits: 50,
        mcpLlmCreditsUsedThisMonth: 0,
    } : FLOBYTE_FREE_PLAN

    if (defaultPlanDef) {
        log.info({ platformId, planName: defaultPlanDef.name }, 'Assigning default plan definition to new platform')
    }

    const plan: Omit<PlatformPlan, 'created' | 'updated'> = {
        ...basePlan,
        id: apId(),
        platformId,
        stripeCustomerId,
        stripeSubscriptionStartDate: apDayjs().startOf('month').unix(),
        stripeSubscriptionEndDate: apDayjs().endOf('month').unix(),
        aiCreditsAutoTopUpState: AiCreditsAutoTopUpState.DISABLED,
    }

    const saved = await floBytePlanRepo().save(plan)
    if (!isNil(saved.plan)) {
        await distributedStore.put(getPlatformPlanNameKey(platformId), saved.plan)
    }

    // Mirror to Lago (no-op when AP_LAGO_ENABLED is unset; fail-soft).
    // Runs after save() so Lago can link to the same Stripe customer
    // we just created; if Lago is down, the platform still exists
    // and can be backfilled later.
    try {
        await lagoBillingBridge(log).provisionFromInitialPlan({
            platformId,
            owner: user,
            planName: saved.plan,
            stripeCustomerId,
        })
    } catch (err) {
        log.warn({ err, platformId }, 'Lago provision failed (non-fatal)')
    }

    return saved
}

async function createInitialCustomer(user: UserWithMetaInformation, platformId: string, log: FastifyBaseLogger): Promise<string | undefined> {
    const environment = system.getOrThrow(AppSystemProp.ENVIRONMENT)
    if (environment === ApEnvironment.TESTING) return undefined

    const stripe = floByteStripeService(log).getStripe()
    if (isNil(stripe)) return undefined

    return floByteStripeService(log).createCustomer(user, platformId)
}

/**
 * Runs on FLOBYTE startup to ensure super admin platforms have all features enabled.
 * Safe to run on every restart — it's idempotent and skips platforms that are already configured.
 */
export async function initializeSuperAdminPlan(log: FastifyBaseLogger): Promise<void> {
    const superAdminEmails = (system.get(AppSystemProp.SUPER_ADMIN_EMAIL) ?? '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length > 0)

    if (superAdminEmails.length === 0) {
        log.info('SUPER_ADMIN_EMAIL not set, skipping super admin plan initialization')
        return
    }

    for (const email of superAdminEmails) {
        try {
            const identity = await userIdentityService(log).getIdentityByEmail(email)
            if (isNil(identity)) {
                log.info({ email }, 'Super admin identity not found yet, skipping plan init')
                continue
            }

            const users = await userService.getByIdentityId({ identityId: identity.id })
            for (const user of users) {
                if (isNil(user.platformId)) continue

                const plan = await floByteBillingService(log).getOrCreateForPlatform(user.platformId)
                if (plan.apiKeysEnabled && plan.auditLogEnabled && plan.eventStreamingEnabled) {
                    continue // Already configured with full feature access
                }

                await floBytePlanRepo().save({
                    ...plan,
                    auditLogEnabled: true,
                    embeddingEnabled: true,
                    globalConnectionsEnabled: true,
                    managePiecesEnabled: true,
                    manageTemplatesEnabled: true,
                    customAppearanceEnabled: true,
                    customDomainsEnabled: true,
                    projectRolesEnabled: true,
                    customRolesEnabled: true,
                    apiKeysEnabled: true,
                    ssoEnabled: false,
                    mfaEnabled: true,
                    ipAllowlistEnabled: true,
                    gdprComplianceEnabled: true,
                    eventStreamingEnabled: true,
                    analyticsEnabled: true,
                    environmentsEnabled: true,
                    tablesEnabled: true,
                    commerceEnabled: true,
                    showPoweredBy: false,
                    teamProjectsLimit: TeamProjectsLimit.UNLIMITED,
                    agentsLimit: null,
                    chatbotsLimit: null,
                    knowledgeBaseDocumentsLimit: null,
                    scheduledTasksLimit: null,
                    channelsLimit: null,
                    mcpToolsLimit: null,
                    usersLimit: null,
                    knowledgeBaseEnabled: true,
                    mcpEnabled: true,
                    agentsEnabled: true,
                    chatbotsEnabled: true,
                    forgeEnabled: true,
                    managedOAuthEnabled: true,
                    forgeSandboxesLimit: null,
                    includedSandboxHours: 1000,
                })
                log.info({ email, platformId: user.platformId }, 'Super admin platform features enabled')
            }
        }
        catch (err) {
            log.warn({ email, err }, 'Failed to initialize super admin plan — user may not have signed up yet')
        }
    }
}
