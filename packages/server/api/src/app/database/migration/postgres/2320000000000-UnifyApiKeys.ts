import { MigrationInterface, QueryRunner } from 'typeorm'

export class UnifyApiKeys2320000000000 implements MigrationInterface {
    name = 'UnifyApiKeys2320000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // 1. Drop the separate engage_api_key table. Net-new table, no rows in prod.
        await queryRunner.query(`DROP TABLE IF EXISTS "engage_api_key"`)

        // 2. Extend flobyte_api_key to carry location scope, rate limit, expiry, and soft-revoke state.
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            ADD COLUMN IF NOT EXISTS "locationId" character varying(21),
            ADD COLUMN IF NOT EXISTS "rateLimitPerMinute" integer,
            ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN IF NOT EXISTS "status" character varying(16) NOT NULL DEFAULT 'active',
            ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP WITH TIME ZONE,
            ADD COLUMN IF NOT EXISTS "revokedByUserId" character varying(21)
        `)

        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "idx_flobyte_api_key_location" ON "flobyte_api_key" ("locationId")`,
        )
        await queryRunner.query(
            `CREATE INDEX IF NOT EXISTS "idx_flobyte_api_key_platform_status" ON "flobyte_api_key" ("platformId", "status")`,
        )
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_api_key_platform_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_api_key_location"`)
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            DROP COLUMN IF EXISTS "revokedByUserId",
            DROP COLUMN IF EXISTS "revokedAt",
            DROP COLUMN IF EXISTS "status",
            DROP COLUMN IF EXISTS "expiresAt",
            DROP COLUMN IF EXISTS "rateLimitPerMinute",
            DROP COLUMN IF EXISTS "locationId"
        `)
        // Recreate engage_api_key for rollback symmetry (empty table).
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "engage_api_key" (
                "id" character varying(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21),
                "displayName" character varying(128) NOT NULL,
                "hashedValue" character varying(128) NOT NULL,
                "truncatedValue" character varying(16) NOT NULL,
                "status" character varying(16) NOT NULL DEFAULT 'active',
                "scopes" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "rateLimitPerMinute" integer,
                "expiresAt" TIMESTAMP WITH TIME ZONE,
                "lastUsedAt" TIMESTAMP WITH TIME ZONE,
                "createdByUserId" character varying(21),
                "revokedAt" TIMESTAMP WITH TIME ZONE,
                "revokedByUserId" character varying(21)
            )
        `)
    }
}
