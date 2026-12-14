import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add `includedEmailCredits` to FloByte plan definitions, matching the
 * existing `includedSmsCredits` pattern. Per-channel monthly quotas
 * gate Campaign sends; overage flows through chargeable-actions to
 * Stripe usage-based billing.
 *
 * Default 0 = no included credits; existing plans on this table must
 * be re-seeded to bump their email allowance.
 */
export class AddPlanIncludedEmailCredits2840000000000 implements MigrationInterface {
    name = 'AddPlanIncludedEmailCredits2840000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "includedEmailCredits" integer NOT NULL DEFAULT 0
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            DROP COLUMN IF EXISTS "includedEmailCredits"
        `)
    }
}
