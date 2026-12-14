import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add the `commerceEnabled` feature flag to plan-related tables.
 *
 * Gates the entire commerce hub (products / inventory / quotes / orders /
 * customer addresses) at the platform plan level. The api's
 * `commerce-module` reads this via `platformMustHaveFeatureEnabled`
 * before allowing any operator routes through; the public quote
 * acceptance route inline-checks the flag against the quote's project's
 * platform.
 *
 * Defaults to `true` for existing rows so platforms that already use
 * slice 1's Products UI don't lose access on deploy. New plan templates
 * also default true at the entity-schema level. To monetize commerce,
 * flip the default at the plan_definition level and re-seed plans;
 * existing customers can be moved off via plan changes.
 */
export class AddCommerceFeatureFlag2980000000000 implements MigrationInterface {
    name = 'AddCommerceFeatureFlag2980000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // platform_plan — per-platform realized plan
        await queryRunner.query(`
            ALTER TABLE "platform_plan"
            ADD COLUMN IF NOT EXISTS "commerceEnabled" boolean NOT NULL DEFAULT true
        `)

        // flobyte_platform_plan — FloByte multi-tenant variant
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "commerceEnabled" boolean NOT NULL DEFAULT true
        `)

        // flobyte_plan_definition — plan templates the operator picks from
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "commerceEnabled" boolean NOT NULL DEFAULT true
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            DROP COLUMN IF EXISTS "commerceEnabled"
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            DROP COLUMN IF EXISTS "commerceEnabled"
        `)
        await queryRunner.query(`
            ALTER TABLE "platform_plan"
            DROP COLUMN IF EXISTS "commerceEnabled"
        `)
    }
}
