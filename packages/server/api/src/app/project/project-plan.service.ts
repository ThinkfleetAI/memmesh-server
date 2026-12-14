import {
    apId,
    isNil,
    PiecesFilterType,
    ProjectPlan,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In } from 'typeorm'
import { repoFactory } from '../core/db/repo-factory'
import { ProjectPlanEntity } from './project-plan.entity'

const planRepo = repoFactory<ProjectPlan>(ProjectPlanEntity)

const DEFAULT_PLAN_NAME = 'free'

function buildDefaultPlan(projectId: string): Omit<ProjectPlan, 'created' | 'updated'> {
    return {
        id: apId(),
        projectId,
        name: DEFAULT_PLAN_NAME,
        pieces: [],
        piecesFilterType: PiecesFilterType.NONE,
        locked: false,
    }
}

async function ensurePlanExists(projectId: string): Promise<ProjectPlan> {
    const existing = await planRepo().findOneBy({ projectId })
    if (!isNil(existing)) {
        return existing
    }
    await planRepo().upsert(buildDefaultPlan(projectId), ['projectId'])
    return planRepo().findOneByOrFail({ projectId })
}

export const projectLimitsService = (_log: FastifyBaseLogger) => ({
    async upsert(
        fields: Record<string, unknown>,
        projectId: string,
    ): Promise<ProjectPlan> {
        const plan = await ensurePlanExists(projectId)

        const patch: Record<string, unknown> = {}
        if (fields.pieces !== undefined) patch.pieces = fields.pieces
        if (fields.piecesFilterType !== undefined) patch.piecesFilterType = fields.piecesFilterType
        if (fields.nickname !== undefined) patch.name = fields.nickname
        if (fields.locked !== undefined) patch.locked = fields.locked

        await planRepo().update(plan.id, patch)
        return planRepo().findOneByOrFail({ projectId })
    },

    async getOrCreateDefaultPlan(projectId: string): Promise<ProjectPlan> {
        return ensurePlanExists(projectId)
    },

    async getOrCreateDefaultPlansForProjects(projectIds: string[]): Promise<Map<string, ProjectPlan>> {
        if (projectIds.length === 0) {
            return new Map()
        }

        const found = await planRepo().findBy({ projectId: In(projectIds) })
        const result = new Map<string, ProjectPlan>(found.map((p) => [p.projectId, p]))

        const missing = projectIds.filter((id) => !result.has(id))
        for (const id of missing) {
            const created = await ensurePlanExists(id)
            result.set(id, created)
        }

        return result
    },
})
