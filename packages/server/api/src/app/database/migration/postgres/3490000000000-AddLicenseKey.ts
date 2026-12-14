import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 7a — engine license issuance.
 *
 * `license_key` stores the long-lived opaque tokens customers paste
 * into their self-host engine or local desktop config. The engine
 * exchanges a key for a short-lived JWT via /license/validate-key;
 * the JWT is what the engine actually verifies on each Save.
 *
 * One license_key row per (platform, customer, environment). Multiple
 * environments per customer let a single subscription power both a
 * desktop install and a self-host SaaS deployment.
 *
 * Plan claims (memoryCap, features) live on this row so the issue
 * endpoint can build a JWT without a Lago round-trip on every refresh.
 * Lago is the source of truth at subscription time; we cache the
 * derived limits here. A nightly job (or webhook) reconciles.
 */
export class AddLicenseKey3490000000000 implements MigrationInterface {
    name = 'AddLicenseKey3490000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "license_key" (
                "id"            varchar(21)   PRIMARY KEY,
                "created"       timestamp with time zone NOT NULL DEFAULT now(),
                "updated"       timestamp with time zone NOT NULL DEFAULT now(),
                "platformId"    varchar(21)   NOT NULL,
                "customerId"    varchar(255)  NOT NULL,
                "keyHash"       varchar(128)  NOT NULL,
                "keyPreview"    varchar(16)   NOT NULL,
                "planTier"      varchar(32)   NOT NULL,
                "environment"   varchar(32)   NOT NULL,
                "memoryCap"     bigint        NOT NULL,
                "features"      jsonb         NOT NULL DEFAULT '[]'::jsonb,
                "hostBinding"   text          NULL,
                "expiresAt"     timestamp with time zone NULL,
                "revokedAt"     timestamp with time zone NULL,
                "lastUsedAt"    timestamp with time zone NULL,
                "label"         varchar(255)  NULL
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_license_key_hash"
              ON "license_key" ("keyHash")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_license_key_customer"
              ON "license_key" ("platformId", "customerId", "environment")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_license_key_customer"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_license_key_hash"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "license_key"`)
    }
}
