import { apDayjs } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { floBytePlanRepo } from './billing.service'

export const floByteSmsCreditsService = (log: FastifyBaseLogger) => ({

    async getUsage(platformId: string): Promise<{ used: number, limit: number, remaining: number }> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) {
            return { used: 0, limit: 0, remaining: 0 }
        }

        await tryResetMonthly(platformId, plan.lastSmsResetDate, log)

        const current = await floBytePlanRepo().findOneByOrFail({ platformId })
        const used = current.smsCreditsUsedThisMonth
        const limit = current.includedSmsCredits
        return {
            used,
            limit,
            remaining: Math.max(0, limit - used),
        }
    },

    async checkQuota(platformId: string): Promise<boolean> {
        const usage = await floByteSmsCreditsService(log).getUsage(platformId)
        return usage.remaining > 0
    },

    async trackSms(platformId: string, count = 1): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'smsCreditsUsedThisMonth', count)
    },

    async addPurchasedCredits(platformId: string, count: number): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'includedSmsCredits', count)
        log.info({ platformId, count }, 'Added purchased SMS credits to plan')
    },
})

async function tryResetMonthly(platformId: string, lastResetDate: string | undefined | null, log: FastifyBaseLogger): Promise<void> {
    const shouldReset = isNil(lastResetDate) || apDayjs().diff(apDayjs(lastResetDate), 'month') >= 1

    if (!shouldReset) return

    await floBytePlanRepo().update({ platformId }, {
        smsCreditsUsedThisMonth: 0,
        lastSmsResetDate: new Date().toISOString(),
    })

    log.info({ platformId }, 'Reset monthly SMS credits counter')
}
