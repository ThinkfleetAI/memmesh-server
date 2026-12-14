import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds nullable per-project override columns for the org chart safety
 * limits to org_settings. Each project can dial its limits independently
 * of the platform plan defaults.
 *
 * NULL = inherit the platform plan value (which itself falls back to
 * the DEFAULT_* constants in org-chart-limits.ts).
 *
 * The lookup precedence in getOrgChartLimits() becomes:
 *   1. org_settings.orgChartMax*Override   (per-project, this migration)
 *   2. flobyte_platform_plan.orgChartMax*  (per-platform admin)
 *   3. DEFAULT_*                            (hardcoded fallback)
 *
 * Server-side clamps the override to the platform ceiling so a project
 * can't exceed admin-imposed maximums.
 */
export class AddOrgChartLimitOverrides2090000000007 implements MigrationInterface {
    name = 'AddOrgChartLimitOverrides2090000000007'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "org_settings"
            ADD COLUMN IF NOT EXISTS "orgChartMaxDepthOverride" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "org_settings"
            ADD COLUMN IF NOT EXISTS "orgChartMaxPositionsOverride" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "org_settings"
            ADD COLUMN IF NOT EXISTS "orgChartMaxDirectReportsOverride" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "org_settings"
            ADD COLUMN IF NOT EXISTS "orgChartMaxLayerWidthOverride" integer
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "org_settings" DROP COLUMN IF EXISTS "orgChartMaxLayerWidthOverride"`)
        await queryRunner.query(`ALTER TABLE "org_settings" DROP COLUMN IF EXISTS "orgChartMaxDirectReportsOverride"`)
        await queryRunner.query(`ALTER TABLE "org_settings" DROP COLUMN IF EXISTS "orgChartMaxPositionsOverride"`)
        await queryRunner.query(`ALTER TABLE "org_settings" DROP COLUMN IF EXISTS "orgChartMaxDepthOverride"`)
    }
}
