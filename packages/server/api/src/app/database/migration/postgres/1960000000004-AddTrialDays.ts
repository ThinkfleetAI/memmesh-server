import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddTrialDays1960000000004 implements MigrationInterface {
    name = 'AddTrialDays1960000000004'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add trialDays to plan definition (template field)
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN "trialDays" integer NOT NULL DEFAULT 0
        `)

        // Add trial tracking to platform plan (per-platform state)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN "trialStartDate" character varying,
            ADD COLUMN "trialEndDate" character varying
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP COLUMN IF EXISTS "trialEndDate",
            DROP COLUMN IF EXISTS "trialStartDate"
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            DROP COLUMN IF EXISTS "trialDays"
        `)
    }
}
