import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Backfills columns on `flobyte_platform_plan` that the
 * FloBytePlatformPlanEntity schema expects but no upstream migration ever
 * wrote. On flobyte-qa these columns were added ad-hoc; the platform boots
 * against an empty DB where that ad-hoc DDL never ran, so the billing
 * service crashed querying `billingMode`.
 *
 * Mirrors AddBillingModeAndProductBundles1990000000008 which added the
 * same columns to `flobyte_plan_definition` only.
 */
export class AddBillingModeToPlatformPlan2450000000000 implements MigrationInterface {
    name = 'AddBillingModeToPlatformPlan2450000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "billingMode" varchar(50) NOT NULL DEFAULT 'monthly'`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "productFlowsEnabled" boolean NOT NULL DEFAULT true`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "productChatbotsEnabled" boolean NOT NULL DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "productAgentsEnabled" boolean NOT NULL DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "productGovernanceEnabled" boolean NOT NULL DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "productSandboxEnabled" boolean NOT NULL DEFAULT false`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "productSandboxEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "productGovernanceEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "productAgentsEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "productChatbotsEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "productFlowsEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "billingMode"`)
    }
}
