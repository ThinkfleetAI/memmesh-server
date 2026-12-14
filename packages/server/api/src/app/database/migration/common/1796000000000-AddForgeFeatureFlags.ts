import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddForgeFeatureFlags1796000000000 implements MigrationInterface {
    name = 'AddForgeFeatureFlags1796000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "forgeEnabled" BOOLEAN DEFAULT false
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "forgeSandboxesLimit" INTEGER
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "forgeEnabled" BOOLEAN DEFAULT false
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "forgeSandboxesLimit" INTEGER
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "forgeSandboxesLimit"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "forgeEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "forgeSandboxesLimit"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "forgeEnabled"`)
    }
}
