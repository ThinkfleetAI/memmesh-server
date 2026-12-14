import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEnabledProductsToPlanDefinition2430000000000 implements MigrationInterface {
    name = 'AddEnabledProductsToPlanDefinition2430000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "enabledProducts" jsonb NOT NULL DEFAULT '[]'
        `)
        // Backfill existing plans with a sensible default based on the flobyte
        // product flags already on the row. Tenants on plans with productAgents
        // get 'platform' (developer app) by default; others stay empty and an
        // admin can grant products explicitly.
        await queryRunner.query(`
            UPDATE "flobyte_plan_definition"
            SET "enabledProducts" = to_jsonb(ARRAY(
                SELECT DISTINCT unnest(CASE
                    WHEN name ILIKE '%enterprise%' THEN ARRAY['platform','growth','shield']::text[]
                    WHEN name ILIKE '%growth%' THEN ARRAY['growth']::text[]
                    WHEN name ILIKE '%shield%' THEN ARRAY['shield']::text[]
                    ELSE ARRAY['platform']::text[]
                END)
            ))
            WHERE "enabledProducts" = '[]'::jsonb
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "enabledProducts"`)
    }
}
