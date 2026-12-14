import { EntitySchema } from 'typeorm'
import { ApIdSchema } from '../database/database-common'

export type PlatformLicenseStateRow = {
    platformId: string
    /** Free-form plan name as returned by billing (Lago plan_code).
     *  Stored verbatim; never normalized to a fixed enum. */
    planTier: string
    memoryCap: string
    /** Per-month allowance for ingested events. -1 = unlimited. */
    eventsMonthlyLimit: string
    /** Per-month allowance for predictions. -1 = unlimited. */
    predictionsMonthlyLimit: string
    /** Cap on active behaviors/triggers. -1 = unlimited. */
    behaviorsLimit: string
    features: string[]
    hostBinding: string | null
    expiresAt: string | null
    revokedAt: string | null
    updated: string
}

export const PlatformLicenseStateEntity = new EntitySchema<PlatformLicenseStateRow>({
    name: 'platform_license_state',
    columns: {
        platformId: { ...ApIdSchema, primary: true },
        planTier: { type: String, length: 32, nullable: false, default: 'free' },
        memoryCap: { type: 'bigint', nullable: false, default: 500 },
        eventsMonthlyLimit: { type: 'bigint', nullable: false, default: -1 },
        predictionsMonthlyLimit: { type: 'bigint', nullable: false, default: -1 },
        behaviorsLimit: { type: 'bigint', nullable: false, default: -1 },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        features: { type: 'jsonb', nullable: false, default: [] as any },
        hostBinding: { type: 'text', nullable: true },
        expiresAt: { type: 'timestamp with time zone', nullable: true },
        revokedAt: { type: 'timestamp with time zone', nullable: true },
        updated: { type: 'timestamp with time zone', updateDate: true },
    },
    indices: [
        { name: 'idx_platform_license_state_updated', columns: ['updated'] },
    ],
})
