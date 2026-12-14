import { apDayjs } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { floBytePlanRepo } from './billing.service'

export const floByteMeetingMinutesCreditsService = (log: FastifyBaseLogger) => ({

    async getUsage(platformId: string): Promise<{ used: number, limit: number, remaining: number }> {
        const plan = await floBytePlanRepo().findOneBy({ platformId })
        if (isNil(plan)) {
            return { used: 0, limit: 0, remaining: 0 }
        }

        await tryResetMonthly(platformId, plan.lastMeetingResetDate, log)

        const current = await floBytePlanRepo().findOneByOrFail({ platformId })
        const used = current.meetingMinutesUsedThisMonth
        const limit = current.includedMeetingMinutes
        return {
            used,
            limit,
            remaining: Math.max(0, limit - used),
        }
    },

    async checkQuota(platformId: string): Promise<boolean> {
        const usage = await floByteMeetingMinutesCreditsService(log).getUsage(platformId)
        return usage.remaining > 0
    },

    async trackMinutes(platformId: string, minutes: number): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'meetingMinutesUsedThisMonth', minutes)
    },

    async addPurchasedMinutes(platformId: string, minutes: number): Promise<void> {
        await floBytePlanRepo().increment({ platformId }, 'includedMeetingMinutes', minutes)
        log.info({ platformId, minutes }, 'Added purchased meeting minutes to plan')
    },
})

async function tryResetMonthly(platformId: string, lastResetDate: string | undefined | null, log: FastifyBaseLogger): Promise<void> {
    const shouldReset = isNil(lastResetDate) || apDayjs().diff(apDayjs(lastResetDate), 'month') >= 1

    if (!shouldReset) return

    await floBytePlanRepo().update({ platformId }, {
        meetingMinutesUsedThisMonth: 0,
        lastMeetingResetDate: new Date().toISOString(),
    })

    log.info({ platformId }, 'Reset monthly meeting minutes counter')
}
