import { EntitySchema } from 'typeorm'
import { ApIdSchema } from '../database/database-common'

export type LicenseKeyRow = {
    id: string
    created: string
    updated: string
    platformId: string
    customerId: string
    /** SHA-256 of the raw license key. We store only the hash so the
     *  raw key, like a password, cannot be recovered from a DB dump. */
    keyHash: string
    /** First 8 chars of the raw key, for UI display ("tflk_3f2a…"). */
    keyPreview: string
    planTier: 'free' | 'pro' | 'team' | 'enterprise'
    environment: 'desktop' | 'self_host_saas' | 'thinkfleet_saas'
    /** Per (platform, project) memory cap as int64. Engine treats the
     *  string value '9223372036854775807' (i64::MAX) as unlimited. */
    memoryCap: string
    features: string[]
    /** Optional fingerprint binding for self_host_saas environments. */
    hostBinding: string | null
    expiresAt: string | null
    revokedAt: string | null
    lastUsedAt: string | null
    /** Human-readable label the customer set ("desktop laptop", "prod env"). */
    label: string | null
    /** Lago subscription external_id when the key was issued by the Lago
     *  subscription lifecycle (webhook-minted). Null for legacy / super-admin
     *  issued keys. Used by the renewal sweep to extend expiresAt on yearly
     *  billing events and to revoke on subscription.terminated. */
    lagoSubscriptionId: string | null
}

export const LicenseKeyEntity = new EntitySchema<LicenseKeyRow>({
    name: 'license_key',
    columns: {
        id: { ...ApIdSchema, primary: true },
        created: { type: 'timestamp with time zone', createDate: true },
        updated: { type: 'timestamp with time zone', updateDate: true },
        platformId: { ...ApIdSchema, nullable: false },
        customerId: { type: String, length: 255, nullable: false },
        keyHash: { type: String, length: 128, nullable: false },
        keyPreview: { type: String, length: 16, nullable: false },
        planTier: { type: String, length: 32, nullable: false },
        environment: { type: String, length: 32, nullable: false },
        memoryCap: { type: 'bigint', nullable: false },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        features: { type: 'jsonb', nullable: false, default: [] as any },
        hostBinding: { type: 'text', nullable: true },
        expiresAt: { type: 'timestamp with time zone', nullable: true },
        revokedAt: { type: 'timestamp with time zone', nullable: true },
        lastUsedAt: { type: 'timestamp with time zone', nullable: true },
        label: { type: String, length: 255, nullable: true },
        lagoSubscriptionId: { type: String, length: 255, nullable: true },
    },
    indices: [
        { name: 'idx_license_key_hash', columns: ['keyHash'], unique: true },
        { name: 'idx_license_key_customer', columns: ['platformId', 'customerId', 'environment'] },
        { name: 'idx_license_key_lago_sub', columns: ['lagoSubscriptionId'] },
    ],
})
