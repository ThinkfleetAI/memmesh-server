import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddManagedOAuthFlag2030000000000 implements MigrationInterface {
    name = 'AddManagedOAuthFlag2030000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "managedOAuthEnabled" boolean NOT NULL DEFAULT false
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "managedOAuthEnabled" boolean NOT NULL DEFAULT false
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP COLUMN IF EXISTS "managedOAuthEnabled"
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            DROP COLUMN IF EXISTS "managedOAuthEnabled"
        `)
    }
}
