import { FastifyBaseLogger } from 'fastify'

const NOT_AVAILABLE = 'Platform OAuth2 is not available in this edition'

/**
 * Platform-level OAuth2 token service.
 * Not available in the open-source edition — claim and refresh both throw.
 */
export const platformOAuth2Service = (_logger: FastifyBaseLogger) => ({
    async claim(_opts: unknown): Promise<never> {
        throw new Error(NOT_AVAILABLE)
    },
    async refresh(_opts: unknown): Promise<never> {
        throw new Error(NOT_AVAILABLE)
    },
})
