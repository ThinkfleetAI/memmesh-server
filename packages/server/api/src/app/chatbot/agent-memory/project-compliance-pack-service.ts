import { apId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import {
    ProjectCompliancePackEntity,
    type ProjectCompliancePackRow,
} from './project-compliance-pack-entity'

const repo = repoFactory(ProjectCompliancePackEntity)

export type UpsertProjectCompliancePackParams = {
    platformId: string
    projectId: string
    packId: string
    enabled: boolean
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    config?: Record<string, any>
    enabledByUserId: string | null
}

/**
 * CRUD for per-project compliance pack enablement (Phase 3g v4 / v5).
 *
 * The Rust engine reads this table directly via sqlx on every Search /
 * Context / Save / HardDelete hook fan-out, with a 30s cache TTL.
 * Toggles applied here take effect within that window — fast enough
 * for admin UI ergonomics, slow enough that the read path doesn't
 * touch the DB on every request.
 *
 * This is the only memory-adjacent surface that stays in TS: it's
 * product config, not memory logic. The rule a pack enforces still
 * lives in Rust; this table just toggles WHICH packs run.
 */
export const projectCompliancePackService = (_log: FastifyBaseLogger) => ({
    async list(platformId: string, projectId: string): Promise<ProjectCompliancePackRow[]> {
        return repo().find({
            where: { platformId, projectId },
            order: { packId: 'ASC' },
        })
    },

    async upsert(params: UpsertProjectCompliancePackParams): Promise<ProjectCompliancePackRow> {
        const existing = await repo().findOne({
            where: { projectId: params.projectId, packId: params.packId },
        })
        if (existing) {
            await repo().update(
                { id: existing.id },
                {
                    enabled: params.enabled,
                    config: params.config ?? existing.config,
                    enabledByUserId: params.enabledByUserId,
                },
            )
            const refreshed = await repo().findOneByOrFail({ id: existing.id })
            return refreshed
        }
        const row: ProjectCompliancePackRow = {
            id: apId(),
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
            platformId: params.platformId,
            projectId: params.projectId,
            packId: params.packId,
            enabled: params.enabled,
            config: params.config ?? {},
            enabledByUserId: params.enabledByUserId,
        }
        await repo().save(row)
        return row
    },

    async remove(platformId: string, projectId: string, packId: string): Promise<boolean> {
        const result = await repo().delete({ platformId, projectId, packId })
        return (result.affected ?? 0) > 0
    },
})
