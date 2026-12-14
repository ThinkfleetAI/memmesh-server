import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddGlobalIntegrationConfig2020000000000 implements MigrationInterface {
    name = 'AddGlobalIntegrationConfig2020000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Allow platformId to be NULL for GLOBAL-scope configs (super admin managed)
        // Existing rows stay platform-scoped — this only enables new global configs.
        await queryRunner.query(`
            ALTER TABLE "integration_config"
            ALTER COLUMN "platformId" DROP NOT NULL
        `)

        // Drop and recreate the unique constraint to allow NULL platformId
        // for global configs (one per providerSlug globally).
        await queryRunner.query(`
            ALTER TABLE "integration_config"
            DROP CONSTRAINT IF EXISTS "uq_integration_config_platform_project_provider"
        `)

        // Unique by (platformId, projectId, providerSlug) — NULLs are distinct in postgres by default,
        // so we use a partial unique index to enforce uniqueness properly.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_integration_config_global"
            ON "integration_config" ("providerSlug")
            WHERE "platformId" IS NULL AND "projectId" IS NULL
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_integration_config_platform"
            ON "integration_config" ("platformId", "providerSlug")
            WHERE "platformId" IS NOT NULL AND "projectId" IS NULL
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_integration_config_project"
            ON "integration_config" ("platformId", "projectId", "providerSlug")
            WHERE "platformId" IS NOT NULL AND "projectId" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_integration_config_project"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_integration_config_platform"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_integration_config_global"`)
        // Can't restore NOT NULL if any GLOBAL configs exist
        await queryRunner.query(`
            ALTER TABLE "integration_config"
            ADD CONSTRAINT "uq_integration_config_platform_project_provider"
            UNIQUE ("platformId", "projectId", "providerSlug")
        `)
    }
}
