import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddBillingModeAndProductBundles1990000000008 implements MigrationInterface {
    name = 'AddBillingModeAndProductBundles1990000000008'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "billingMode" varchar(50) DEFAULT 'monthly'`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "includedUsageCents" integer DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "productFlowsEnabled" boolean DEFAULT true`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "productChatbotsEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "productAgentsEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "productGovernanceEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "productSandboxEnabled" boolean DEFAULT false`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "productSandboxEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "productGovernanceEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "productAgentsEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "productChatbotsEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "productFlowsEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "includedUsageCents"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "billingMode"`)
    }
}
