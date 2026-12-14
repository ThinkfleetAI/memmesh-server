import { SeekPage } from '@activepieces/shared'

/**
 * Custom domain management service.
 * Not available in the open-source edition — every operation
 * either returns null/empty or silently succeeds.
 */
export const customDomainService = {
    async delete(_opts: { id: string; platformId: string }): Promise<void> {},

    async getOneByIdOrThrow(_id: string): Promise<null> {
        return null
    },

    async getOneByDomain(_opts: { domain: string }): Promise<null> {
        return null
    },

    async getOneByPlatform(_opts: { platformId: string | null }): Promise<null> {
        return null
    },

    async verifyDomain(_opts: { platformId: string; id: string }): Promise<void> {},

    async create(_opts: { domain: string; platformId: string }): Promise<null> {
        return null
    },

    async getPlatformUrlFromEmail(_email: string): Promise<string | null> {
        return null
    },

    async list(_opts: { request: unknown; platformId: string }): Promise<SeekPage<never>> {
        return { data: [], next: null, previous: null }
    },
}
