import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddGlobalOAuthApps1783000000000 implements MigrationInterface {
    name = 'AddGlobalOAuthApps1783000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Check if oauth_app table exists
        const tableExists = await queryRunner.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables
                WHERE table_name = 'oauth_app'
            )
        `)
        if (!tableExists[0].exists) {
            return
        }

        // Drop existing FK constraint
        await queryRunner.query(`
            ALTER TABLE "oauth_app" DROP CONSTRAINT IF EXISTS "fk_oauth_app_platform_id"
        `)

        // Drop existing unique index
        await queryRunner.query(`
            DROP INDEX IF EXISTS "idx_oauth_app_platformId_pieceName"
        `)

        // Make platformId nullable (NULL = global OAuth app)
        await queryRunner.query(`
            ALTER TABLE "oauth_app" ALTER COLUMN "platformId" DROP NOT NULL
        `)

        // Re-add FK constraint (nullable FK is fine — NULL rows are simply not checked)
        await queryRunner.query(`
            ALTER TABLE "oauth_app"
            ADD CONSTRAINT "fk_oauth_app_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `)

        // Partial unique index for platform-scoped apps
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_oauth_app_platformId_pieceName"
            ON "oauth_app" ("platformId", "pieceName") WHERE "platformId" IS NOT NULL
        `)

        // Partial unique index for global apps (one per piece)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_oauth_app_global_pieceName"
            ON "oauth_app" ("pieceName") WHERE "platformId" IS NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const tableExists = await queryRunner.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables
                WHERE table_name = 'oauth_app'
            )
        `)
        if (!tableExists[0].exists) {
            return
        }

        // Drop partial indexes
        await queryRunner.query(`
            DROP INDEX IF EXISTS "idx_oauth_app_global_pieceName"
        `)
        await queryRunner.query(`
            DROP INDEX IF EXISTS "idx_oauth_app_platformId_pieceName"
        `)

        // Drop FK
        await queryRunner.query(`
            ALTER TABLE "oauth_app" DROP CONSTRAINT IF EXISTS "fk_oauth_app_platform_id"
        `)

        // Remove global OAuth apps (platformId IS NULL) before making column NOT NULL
        await queryRunner.query(`
            DELETE FROM "oauth_app" WHERE "platformId" IS NULL
        `)

        // Make platformId NOT NULL again
        await queryRunner.query(`
            ALTER TABLE "oauth_app" ALTER COLUMN "platformId" SET NOT NULL
        `)

        // Recreate original FK and unique index
        await queryRunner.query(`
            ALTER TABLE "oauth_app"
            ADD CONSTRAINT "fk_oauth_app_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_oauth_app_platformId_pieceName"
            ON "oauth_app" ("platformId", "pieceName")
        `)
    }
}
