import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../database/database-common'
import { SecretAccessGrant } from './secret-broker-types'

// The auditable record of every secret-access request. Rows are immutable at
// creation; the only mutation is the revoke transition (status → revoked,
// revokedAt). This table IS the SaaS broker's audit trail — no secret material
// ever lives here, only the authorization decision + its lifecycle.
export const SecretAccessGrantEntity = new EntitySchema<SecretAccessGrant>({
    name: 'secret_access_grant',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: ApIdSchema,
        projectId: { type: String, nullable: true },
        secretId: { type: String, nullable: true },
        secretName: { type: String, nullable: false },
        actor: { type: String, nullable: false },
        reason: { type: String, nullable: true },
        status: { type: String, nullable: false },
        denyReason: { type: String, nullable: true },
        grantedAt: { type: 'timestamp with time zone', nullable: true },
        expiresAt: { type: 'timestamp with time zone', nullable: true },
        revokedAt: { type: 'timestamp with time zone', nullable: true },
    },
    indices: [
        // Per-secret history + the "who has access to X" lookup.
        {
            name: 'idx_secret_grant_scope',
            columns: ['platformId', 'projectId', 'secretName'],
        },
        // The expiry sweep's work-queue: still-granted rows by expiry.
        {
            name: 'idx_secret_grant_active',
            columns: ['status', 'expiresAt'],
        },
    ],
})
