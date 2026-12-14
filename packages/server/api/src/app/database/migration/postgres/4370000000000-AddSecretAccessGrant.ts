import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Secrets broker — audited scoped credential access.
 *
 * An agent requests time-boxed access to a stored secret; every grant / deny /
 * revoke is an immutable row here. This table is the SaaS broker's audit trail:
 * no secret material lives on it, only the authorization decision + its
 * lifecycle (granted → revoked, or expired past TTL). The broker never returns
 * the secret value to the caller — it issues a scoped authorization the internal
 * connector path honours within the window.
 *
 * Mirrors platform_secret (varchar(21) ids, camelCase). The engine / memmesh-OSS
 * broker is a separate implementation that appends to the hash-chained audit log.
 */
export class AddSecretAccessGrant4370000000000 implements MigrationInterface {
    name = 'AddSecretAccessGrant4370000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "secret_access_grant" (
                "id"          varchar(21) NOT NULL PRIMARY KEY,
                "created"     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated"     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId"  varchar(21)  NOT NULL,
                "projectId"   varchar(21),
                "secretId"    varchar(21),
                "secretName"  varchar(256) NOT NULL,
                "actor"       varchar(128) NOT NULL,
                "reason"      text,
                -- granted | denied | revoked | expired
                "status"      varchar(16)  NOT NULL,
                "denyReason"  varchar(64),
                "grantedAt"   TIMESTAMP WITH TIME ZONE,
                "expiresAt"   TIMESTAMP WITH TIME ZONE,
                "revokedAt"   TIMESTAMP WITH TIME ZONE
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_secret_grant_scope"
                ON "secret_access_grant" ("platformId", "projectId", "secretName")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_secret_grant_active"
                ON "secret_access_grant" ("status", "expiresAt")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_secret_grant_active"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_secret_grant_scope"')
        await queryRunner.query('DROP TABLE IF EXISTS "secret_access_grant"')
    }
}
