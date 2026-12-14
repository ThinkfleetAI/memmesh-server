import { ProjectState, SeekPage } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

const NOT_AVAILABLE = 'Git sync is not available in this edition'

const EMPTY_STATE: ProjectState = { flows: [], connections: [], tables: [] }

/**
 * Git repository synchronisation service.
 * Not available in the open-source edition.
 */
export const gitRepoService = (_logger: FastifyBaseLogger) => ({
    async upsert(_body: unknown): Promise<null> {
        return null
    },

    async getOneByProjectOrThrow(_opts: unknown): Promise<never> {
        throw new Error(NOT_AVAILABLE)
    },

    async getOrThrow(_opts: unknown): Promise<never> {
        throw new Error(NOT_AVAILABLE)
    },

    async list(_opts: unknown): Promise<SeekPage<never>> {
        return { data: [], next: null, previous: null }
    },

    async onDeleted(_opts: unknown): Promise<void> {},

    async push(_opts: unknown): Promise<void> {},

    async getState(_opts: unknown): Promise<ProjectState> {
        return { ...EMPTY_STATE }
    },

    async delete(_opts: unknown): Promise<void> {},
})
