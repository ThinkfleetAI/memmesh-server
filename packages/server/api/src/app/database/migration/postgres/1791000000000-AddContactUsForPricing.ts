import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddContactUsForPricing1791000000000 implements MigrationInterface {
    name = 'AddContactUsForPricing1791000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Plan definition table (marketing display fields)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "contactUsForPricing" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "monthlyPrice" varchar DEFAULT NULL`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "yearlyPrice" varchar DEFAULT NULL`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "featuresDescription" text DEFAULT NULL`)

        // Platform plan table (contactUsForPricing mirrored for billing page display)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "contactUsForPricing" boolean DEFAULT false`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "contactUsForPricing"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "monthlyPrice"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "yearlyPrice"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "featuresDescription"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "contactUsForPricing"`)
    }
}
