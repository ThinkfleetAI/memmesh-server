import { EntitySchema } from 'typeorm'
import { ApIdSchema } from '../database/database-common'

export type LicenseActivationCodeRow = {
    id: string
    created: string
    updated: string
    /** User-facing token. Stored in canonical form (uppercase, hyphens
     *  every 4 chars). Lookups normalize the user-typed value before
     *  matching. */
    code: string
    platformId: string
    /** User the code was minted for. The redeem step issues a license
     *  key tied to this userId so the registered install reports its
     *  owner correctly in audit. */
    userId: string
    /** Tier / cap / features the redeem step will stamp onto the new
     *  license_key. For self-serve desktop these default to free tier;
     *  super-admins can mint enterprise codes with elevated claims. */
    intendedPlanTier: 'free' | 'pro' | 'team' | 'enterprise'
    intendedEnvironment: 'desktop' | 'self_host_saas' | 'thinkfleet_saas'
    intendedMemoryCap: string
    intendedFeatures: string[]
    intendedLabel: string | null
    expiresAt: string
    /** Non-null after redeem. Replays are rejected. */
    usedAt: string | null
    usedByFingerprint: string | null
    usedByLicenseKeyId: string | null
}

export const LicenseActivationCodeEntity = new EntitySchema<LicenseActivationCodeRow>({
    name: 'license_activation_code',
    columns: {
        id: { ...ApIdSchema, primary: true },
        created: { type: 'timestamp with time zone', createDate: true },
        updated: { type: 'timestamp with time zone', updateDate: true },
        code: { type: String, length: 32, nullable: false },
        platformId: { ...ApIdSchema, nullable: false },
        userId: { ...ApIdSchema, nullable: false },
        intendedPlanTier: { type: String, length: 32, nullable: false, default: 'free' },
        intendedEnvironment: { type: String, length: 32, nullable: false, default: 'desktop' },
        intendedMemoryCap: { type: 'bigint', nullable: false, default: '500' },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        intendedFeatures: { type: 'jsonb', nullable: false, default: [] as any },
        intendedLabel: { type: 'text', nullable: true },
        expiresAt: { type: 'timestamp with time zone', nullable: false },
        usedAt: { type: 'timestamp with time zone', nullable: true },
        usedByFingerprint: { type: 'text', nullable: true },
        usedByLicenseKeyId: { ...ApIdSchema, nullable: true },
    },
    indices: [
        {
            name: 'idx_license_activation_code_unique',
            columns: ['code'],
            unique: true,
        },
        {
            name: 'idx_license_activation_code_user',
            columns: ['platformId', 'userId', 'created'],
        },
    ],
})
