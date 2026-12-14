import { PlatformPlan } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

/**
 * Dedicated workers management.
 * Not available in the open-source edition — no platforms
 * have dedicated workers enabled.
 */
export const dedicatedWorkers = (_logger: FastifyBaseLogger) => ({
    async getPlatformIds(): Promise<string[]> {
        return []
    },

    async isEnabledForPlatform(_pid: string): Promise<boolean> {
        return false
    },

    async updateWorkerConfig(_opts: unknown): Promise<void> {},

    async getWorkerConfig(_pid: string): Promise<PlatformPlan['dedicatedWorkers']> {
        return null
    },
})
