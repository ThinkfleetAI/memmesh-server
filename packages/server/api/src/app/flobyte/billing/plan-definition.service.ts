import { apId, isNil, TeamProjectsLimit } from '@activepieces/shared'
import { repoFactory } from '../../core/db/repo-factory'
import { system } from '../../helper/system/system'
import { FloBytePlatformPlanEntity } from './billing.entity'
import { FloBytePlanDefinition, FloBytePlanDefinitionEntity } from './plan-definition.entity'

export const floBytePlanDefinitionRepo = repoFactory(FloBytePlanDefinitionEntity)
const platformPlanRepo = repoFactory(FloBytePlatformPlanEntity)

export type CreateFloBytePlanDefinitionParams = Omit<FloBytePlanDefinition, 'id' | 'created' | 'updated'>
export type UpdateFloBytePlanDefinitionParams = Partial<CreateFloBytePlanDefinitionParams>

export const floBytePlanDefinitionService = {
    async list(): Promise<FloBytePlanDefinition[]> {
        return floBytePlanDefinitionRepo().find({
            order: { sortOrder: 'ASC', created: 'ASC' },
        })
    },

    async getById(id: string): Promise<FloBytePlanDefinition> {
        return floBytePlanDefinitionRepo().findOneByOrFail({ id })
    },

    async findByPriceId(priceId: string): Promise<FloBytePlanDefinition | null> {
        if (isNil(priceId) || priceId === '') return null
        return floBytePlanDefinitionRepo()
            .createQueryBuilder('plan')
            .where('plan.stripeMonthlyPriceId = :priceId OR plan.stripeYearlyPriceId = :priceId', { priceId })
            .andWhere('plan.isActive = true')
            .getOne()
    },

    async findByName(name: string): Promise<FloBytePlanDefinition | null> {
        return floBytePlanDefinitionRepo().findOneBy({ name })
    },

    async create(data: CreateFloBytePlanDefinitionParams): Promise<FloBytePlanDefinition> {
        if (data.isDefault) {
            await clearOtherDefaults()
        }
        const plan: FloBytePlanDefinition = {
            id: apId(),
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
            ...data,
        }
        return floBytePlanDefinitionRepo().save(plan)
    },

    async update(id: string, data: UpdateFloBytePlanDefinitionParams): Promise<FloBytePlanDefinition> {
        if (data.isDefault) {
            await clearOtherDefaults(id)
        }
        const existing = await floBytePlanDefinitionRepo().findOneByOrFail({ id })
        const updated = await floBytePlanDefinitionRepo().save({ ...existing, ...data })

        // Auto-propagate changes to all platform plans on this plan
        await propagatePlanDefinitionToPlatforms(existing.name, updated)

        return updated
    },

    async delete(id: string): Promise<void> {
        await floBytePlanDefinitionRepo().delete({ id })
    },
}

async function clearOtherDefaults(excludeId?: string): Promise<void> {
    const defaults = await floBytePlanDefinitionRepo().findBy({ isDefault: true })
    for (const plan of defaults) {
        if (plan.id !== excludeId) {
            await floBytePlanDefinitionRepo().update(plan.id, { isDefault: false })
        }
    }
}

async function propagatePlanDefinitionToPlatforms(oldName: string, planDef: FloBytePlanDefinition): Promise<void> {
    const log = system.globalLogger()
    const platformPlans = await platformPlanRepo().findBy({ plan: oldName })
    if (platformPlans.length === 0) return

    log.info({ planName: oldName, platformCount: platformPlans.length }, 'Propagating plan definition changes to platform plans')

    for (const pp of platformPlans) {
        await platformPlanRepo().save({
            ...pp,
            plan: planDef.name,
            activeFlowsLimit: planDef.activeFlowsLimit,
            projectsLimit: planDef.projectsLimit,
            includedAiCredits: planDef.includedAiCredits,
            includedWebSearches: planDef.includedWebSearches,
            teamProjectsLimit: planDef.teamProjectsLimit as TeamProjectsLimit,
            showPoweredBy: planDef.showPoweredBy,
            analyticsEnabled: planDef.analyticsEnabled,
            auditLogEnabled: planDef.auditLogEnabled,
            embeddingEnabled: planDef.embeddingEnabled,
            globalConnectionsEnabled: planDef.globalConnectionsEnabled,
            managePiecesEnabled: planDef.managePiecesEnabled,
            manageTemplatesEnabled: planDef.manageTemplatesEnabled,
            customAppearanceEnabled: planDef.customAppearanceEnabled,
            customDomainsEnabled: planDef.customDomainsEnabled,
            projectRolesEnabled: planDef.projectRolesEnabled,
            apiKeysEnabled: planDef.apiKeysEnabled,
            ssoEnabled: planDef.ssoEnabled,
            mfaEnabled: planDef.mfaEnabled,
            ipAllowlistEnabled: planDef.ipAllowlistEnabled,
            gdprComplianceEnabled: planDef.gdprComplianceEnabled,
            customRolesEnabled: planDef.customRolesEnabled,
            eventStreamingEnabled: planDef.eventStreamingEnabled,
            environmentsEnabled: planDef.environmentsEnabled,
            tablesEnabled: planDef.tablesEnabled,
            agentsLimit: planDef.agentsLimit,
            chatbotsLimit: planDef.chatbotsLimit,
            knowledgeBaseDocumentsLimit: planDef.knowledgeBaseDocumentsLimit,
            scheduledTasksLimit: planDef.scheduledTasksLimit,
            channelsLimit: planDef.channelsLimit,
            mcpToolsLimit: planDef.mcpToolsLimit,
            usersLimit: planDef.usersLimit,
            knowledgeBaseEnabled: planDef.knowledgeBaseEnabled,
            mcpEnabled: planDef.mcpEnabled,
            agentsEnabled: planDef.agentsEnabled,
            chatbotsEnabled: planDef.chatbotsEnabled,
            forgeEnabled: planDef.forgeEnabled,
            managedOAuthEnabled: planDef.managedOAuthEnabled ?? false,
            forgeSandboxesLimit: planDef.forgeSandboxesLimit,
            includedSandboxHours: planDef.includedSandboxHours,
            contactUsForPricing: planDef.contactUsForPricing,
            phoneNumbersLimit: planDef.phoneNumbersLimit,
            includedSmsCredits: planDef.includedSmsCredits,
            includedVoiceMinutes: planDef.includedVoiceMinutes,
            includedMeetingMinutes: planDef.includedMeetingMinutes,
        })
    }
}
