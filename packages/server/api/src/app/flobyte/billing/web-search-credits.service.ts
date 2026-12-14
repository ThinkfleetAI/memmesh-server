import { apDayjs } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { floBytePlanRepo } from './billing.service'

export const floByteWebSearchCreditsService = (log: FastifyBaseLogger) => ({

    async getUsage(platformId: string): Promise<{ used: number, limit: number, remaining: number }> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) {
            return { used: 0, limit: 50, remaining: 50 }
        }

        await tryResetMonthly(platformId, plan.lastWebSearchResetDate, log)

        // Re-fetch after potential reset
        const current = await floBytePlanRepo().findOneByOrFail({ platformId })
        const used = current.webSearchesUsedThisMonth
        const limit = current.includedWebSearches
        return {
            used,
            limit,
            remaining: Math.max(0, limit - used),
        }
    },

    async checkQuota(platformId: string): Promise<boolean> {
        const usage = await floByteWebSearchCreditsService(log).getUsage(platformId)
        return usage.remaining > 0
    },

    async trackSearch(platformId: string): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'webSearchesUsedThisMonth', 1)
    },

    async addPurchasedSearches(platformId: string, searchCount: number): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'includedWebSearches', searchCount)
        log.info({ platformId, searchCount }, 'Added purchased web searches to plan')
    },
})

async function tryResetMonthly(platformId: string, lastResetDate: string | undefined | null, log: FastifyBaseLogger): Promise<void> {
    const shouldReset = isNil(lastResetDate) || apDayjs().diff(apDayjs(lastResetDate), 'month') >= 1

    if (!shouldReset) return

    await floBytePlanRepo().update({ platformId }, {
        webSearchesUsedThisMonth: 0,
        lastWebSearchResetDate: new Date().toISOString(),
    })

    log.info({ platformId }, 'Reset monthly web search counter')
}
