import { FastifyBaseLogger } from 'fastify'

import { repoFactory } from '../core/db/repo-factory'

import {
    PlatformLicenseStateEntity,
    type PlatformLicenseStateRow,
} from './platform-license-state-entity'

const repo = repoFactory(PlatformLicenseStateEntity)

export type UpsertPlatformLicenseStateParams = {
    platformId: string
    planTier: string
    memoryCap: number
    eventsMonthlyLimit: number
    predictionsMonthlyLimit: number
    behaviorsLimit: number
    features?: string[]
    hostBinding?: string | null
    expiresAt?: string | null
    revokedAt?: string | null
}

/**
 * CRUD for per-platform license claims read by the Rust engine in
 * multi-tenant SaaS mode. Each row is the source of truth for one
 * platform's cap + feature set + active subscription state.
 *
 * Writers: Lago webhook (subscription change) and operator admin
 * UI (manual override). Readers: the Rust engine on every Save
 * (via TenantLicenseStore in memory-retrieve, 60s cache).
 */
export const platformLicenseStateService = (_log: FastifyBaseLogger) => ({
    async get(platformId: string): Promise<PlatformLicenseStateRow | null> {
        return repo().findOne({ where: { platformId } })
    },

    async list(): Promise<PlatformLicenseStateRow[]> {
        return repo().find({ order: { updated: 'DESC' }, take: 200 })
    },

    async upsert(params: UpsertPlatformLicenseStateParams): Promise<PlatformLicenseStateRow> {
        const existing = await repo().findOne({ where: { platformId: params.platformId } })
        if (existing) {
            await repo().update(
                { platformId: params.platformId },
                {
                    planTier: params.planTier,
                    memoryCap: String(params.memoryCap),
                    eventsMonthlyLimit: String(params.eventsMonthlyLimit),
                    predictionsMonthlyLimit: String(params.predictionsMonthlyLimit),
                    behaviorsLimit: String(params.behaviorsLimit),
                    features: params.features ?? existing.features,
                    hostBinding: params.hostBinding ?? null,
                    expiresAt: params.expiresAt ?? null,
                    revokedAt: params.revokedAt ?? null,
                },
            )
            return repo().findOneByOrFail({ platformId: params.platformId })
        }
        const row: PlatformLicenseStateRow = {
            platformId: params.platformId,
            planTier: params.planTier,
            memoryCap: String(params.memoryCap),
            eventsMonthlyLimit: String(params.eventsMonthlyLimit),
            predictionsMonthlyLimit: String(params.predictionsMonthlyLimit),
            behaviorsLimit: String(params.behaviorsLimit),
            features: params.features ?? [],
            hostBinding: params.hostBinding ?? null,
            expiresAt: params.expiresAt ?? null,
            revokedAt: params.revokedAt ?? null,
            updated: new Date().toISOString(),
        }
        await repo().save(row)
        return row
    },

    async revoke(platformId: string): Promise<boolean> {
        const result = await repo().update(
            { platformId },
            { revokedAt: new Date().toISOString() },
        )
        return (result.affected ?? 0) > 0
    },

    async restore(platformId: string): Promise<boolean> {
        const result = await repo().update(
            { platformId },
            { revokedAt: null },
        )
        return (result.affected ?? 0) > 0
    },
})
