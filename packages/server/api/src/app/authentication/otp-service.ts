import { FastifyBaseLogger } from 'fastify'

/**
 * One-time password service.
 * Disabled in the open-source edition — OTP creation is a no-op
 * and confirmation always returns false.
 */
export const otpService = (_logger: FastifyBaseLogger) => ({
    async createAndSend(_payload: unknown): Promise<void> {
        return undefined
    },
    async confirm(_payload: unknown): Promise<boolean> {
        return false
    },
})
