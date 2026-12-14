import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddWebSearchCredits1790000000000 implements MigrationInterface {
    name = 'AddWebSearchCredits1790000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "includedWebSearches" integer NOT NULL DEFAULT 50,
            ADD COLUMN IF NOT EXISTS "webSearchesUsedThisMonth" integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS "lastWebSearchResetDate" timestamp with time zone
        `)

        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "includedWebSearches" integer NOT NULL DEFAULT 50
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP COLUMN IF EXISTS "includedWebSearches",
            DROP COLUMN IF EXISTS "webSearchesUsedThisMonth",
            DROP COLUMN IF EXISTS "lastWebSearchResetDate"
        `)

        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            DROP COLUMN IF EXISTS "includedWebSearches"
        `)
    }
}
