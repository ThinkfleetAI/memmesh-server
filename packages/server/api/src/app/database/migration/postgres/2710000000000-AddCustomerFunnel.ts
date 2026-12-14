import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Customer funnel — Phase 2 of the CRM kanban.
 *
 * One row per project; stages stored as JSONB array. Maps each stage to
 * one of the 5 lifecycleStage enum values via stage.lifecycleStage so
 * existing Activepieces triggers + lapsed-customer detection still work.
 *
 * Adds `customer.funnelStageKey` (nullable) for per-customer routing on
 * the kanban; null falls back to grouping by lifecycleStage so existing
 * customers from Phase 1 just work.
 */
export class AddCustomerFunnel2710000000000 implements MigrationInterface {
    name = 'AddCustomerFunnel2710000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "customer_funnel" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(128) NOT NULL,
                "description" text,
                "isDefault" boolean NOT NULL DEFAULT false,
                "stages" jsonb NOT NULL DEFAULT '[]'::jsonb,
                CONSTRAINT "pk_customer_funnel" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_customer_funnel_project" ON "customer_funnel" ("projectId")`)
        // Only one default funnel per project.
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_customer_funnel_project_default" ON "customer_funnel" ("projectId") WHERE "isDefault" = true`)

        await queryRunner.query(`ALTER TABLE "customer" ADD COLUMN IF NOT EXISTS "funnelStageKey" varchar(64)`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_customer_project_funnel_stage" ON "customer" ("projectId", "funnelStageKey")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_customer_project_funnel_stage"`)
        await queryRunner.query(`ALTER TABLE "customer" DROP COLUMN IF EXISTS "funnelStageKey"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_customer_funnel_project_default"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_customer_funnel_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "customer_funnel"`)
    }
}
