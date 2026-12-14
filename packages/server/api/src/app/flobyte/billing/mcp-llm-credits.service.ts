import { apDayjs } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { floBytePlanRepo } from './billing.service'

export const floByteMcpLlmCreditsService = (log: FastifyBaseLogger) => ({

    async getUsage(platformId: string): Promise<{ used: number, limit: number, remaining: number }> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) {
            return { used: 0, limit: 50, remaining: 50 }
        }

        await tryResetMonthly(platformId, plan.lastMcpLlmResetDate, log)

        const current = await floBytePlanRepo().findOneByOrFail({ platformId })
        const used = current.mcpLlmCreditsUsedThisMonth
        const limit = current.includedMcpLlmCredits
        return {
            used,
            limit,
            remaining: Math.max(0, limit - used),
        }
    },

    async checkQuota(platformId: string): Promise<boolean> {
        const usage = await floByteMcpLlmCreditsService(log).getUsage(platformId)
        return usage.remaining > 0
    },

    async trackUsage(platformId: string, credits: number = 1): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'mcpLlmCreditsUsedThisMonth', credits)
    },

    async addPurchasedCredits(platformId: string, count: number): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'includedMcpLlmCredits', count)
        log.info({ platformId, count }, 'Added purchased MCP LLM credits to plan')
    },
})

async function tryResetMonthly(platformId: string, lastResetDate: string | undefined | null, log: FastifyBaseLogger): Promise<void> {
    const shouldReset = isNil(lastResetDate) || apDayjs().diff(apDayjs(lastResetDate), 'month') >= 1

    if (!shouldReset) return

    await floBytePlanRepo().update({ platformId }, {
        mcpLlmCreditsUsedThisMonth: 0,
        lastMcpLlmResetDate: new Date().toISOString(),
    })

    log.info({ platformId }, 'Reset monthly MCP LLM credits counter')
}
