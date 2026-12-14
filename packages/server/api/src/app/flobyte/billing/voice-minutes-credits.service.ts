import { apDayjs } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { floBytePlanRepo } from './billing.service'

export const floByteVoiceMinutesCreditsService = (log: FastifyBaseLogger) => ({

    async getUsage(platformId: string): Promise<{ used: number, limit: number, remaining: number }> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) {
            return { used: 0, limit: 0, remaining: 0 }
        }

        await tryResetMonthly(platformId, plan.lastVoiceResetDate, log)

        const current = await floBytePlanRepo().findOneByOrFail({ platformId })
        const used = current.voiceMinutesUsedThisMonth
        const limit = current.includedVoiceMinutes
        return {
            used,
            limit,
            remaining: Math.max(0, limit - used),
        }
    },

    async checkQuota(platformId: string): Promise<boolean> {
        const usage = await floByteVoiceMinutesCreditsService(log).getUsage(platformId)
        return usage.remaining > 0
    },

    async trackMinutes(platformId: string, minutes: number): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'voiceMinutesUsedThisMonth', minutes)
    },

    async addPurchasedMinutes(platformId: string, minutes: number): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'includedVoiceMinutes', minutes)
        log.info({ platformId, minutes }, 'Added purchased voice minutes to plan')
    },
})

async function tryResetMonthly(platformId: string, lastResetDate: string | undefined | null, log: FastifyBaseLogger): Promise<void> {
    const shouldReset = isNil(lastResetDate) || apDayjs().diff(apDayjs(lastResetDate), 'month') >= 1

    if (!shouldReset) return

    await floBytePlanRepo().update({ platformId }, {
        voiceMinutesUsedThisMonth: 0,
        lastVoiceResetDate: new Date().toISOString(),
    })

    log.info({ platformId }, 'Reset monthly voice minutes counter')
}
