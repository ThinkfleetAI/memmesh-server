import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 7b — per-platform license claims for the multi-tenant SaaS.
 *
 * The single-JWT model fits desktop + self-host (one engine, one
 * customer, one set of claims). It does NOT fit ThinkFleet's own
 * SaaS where one engine instance serves many platforms each with
 * their own subscription tier and cap.
 *
 * This table is what the engine reads on every Save to look up the
 * caller's claims. The TS SaaS writes here whenever a Lago
 * subscription changes (via webhook today, manual admin endpoint
 * for now). The engine caches reads for ~60s.
 *
 * Schema mirrors LicenseClaims in the Rust crate — same field
 * meanings, plain Postgres types. memoryCap is bigint to accommodate
 * the u64::MAX "unlimited" sentinel.
 */
export class AddPlatformLicenseState3500000000000 implements MigrationInterface {
    name = 'AddPlatformLicenseState3500000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "platform_license_state" (
                "platformId"    varchar(21)   PRIMARY KEY,
                "planTier"      varchar(32)   NOT NULL DEFAULT 'free',
                "memoryCap"     bigint        NOT NULL DEFAULT 500,
                "features"      jsonb         NOT NULL DEFAULT '[]'::jsonb,
                "hostBinding"   text          NULL,
                "expiresAt"     timestamp with time zone NULL,
                "revokedAt"     timestamp with time zone NULL,
                "updated"       timestamp with time zone NOT NULL DEFAULT now()
            )
        `)
        // Engine reads by platformId only (it's the PK), but we also
        // want an index for the admin UI's recently-updated list.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_platform_license_state_updated"
              ON "platform_license_state" ("updated" DESC)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_platform_license_state_updated"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "platform_license_state"`)
    }
}
