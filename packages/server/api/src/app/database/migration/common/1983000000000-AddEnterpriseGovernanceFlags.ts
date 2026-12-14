import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEnterpriseGovernanceFlags1983000000000 implements MigrationInterface {
    name = 'AddEnterpriseGovernanceFlags1983000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add governance feature flags to platform_plan (the active plan table)
        await queryRunner.query(`ALTER TABLE "platform_plan" ADD COLUMN IF NOT EXISTS "mfaEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "platform_plan" ADD COLUMN IF NOT EXISTS "ipAllowlistEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "platform_plan" ADD COLUMN IF NOT EXISTS "gdprComplianceEnabled" boolean DEFAULT false`)

        // Also add to flobyte_platform_plan if it exists (legacy table)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "mfaEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "ipAllowlistEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "gdprComplianceEnabled" boolean DEFAULT false`)

        // Add governance feature flags to flobyte_plan_definition
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "mfaEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "ipAllowlistEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "gdprComplianceEnabled" boolean DEFAULT false`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "platform_plan" DROP COLUMN IF EXISTS "mfaEnabled"`)
        await queryRunner.query(`ALTER TABLE "platform_plan" DROP COLUMN IF EXISTS "ipAllowlistEnabled"`)
        await queryRunner.query(`ALTER TABLE "platform_plan" DROP COLUMN IF EXISTS "gdprComplianceEnabled"`)

        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "mfaEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "ipAllowlistEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "gdprComplianceEnabled"`)

        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "mfaEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "ipAllowlistEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "gdprComplianceEnabled"`)
    }
}
