import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Org chart safety controls + multi-tenant scaling.
 *
 * Adds:
 * - Per-platform configurable limits (depth, total positions, direct reports, layer width)
 * - Per-project monthly LLM budget cap on org_settings (the $$$ fix)
 * - lastDecomposedAt on org_position for the 1hr rate limit
 * - Partial index on org_position(projectId, status, heartbeatIntervalSec) for the per-project heartbeat fanout
 *
 * Background: 2026-04-09 prod outage. 1759 positions spawned recursively, $thousands
 * of LLM spend before manual intervention. PR #428 added hardcoded constants and a
 * reset endpoint as the immediate hotfix; this migration backs the long-term fix.
 */
export class AddOrgChartLimits2080000000000 implements MigrationInterface {
    name = 'AddOrgChartLimits2080000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ── Per-platform org chart limits on flobyte_platform_plan ──
        // NULL = use the hardcoded fallback constants in org-chart-service.ts.
        // Existing rows get NULL so behavior is unchanged for platforms that
        // never set these explicitly.
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "orgChartMaxDepth" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "orgChartMaxPositionsPerProject" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "orgChartMaxDirectReportsPerManager" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_platform_plan"
            ADD COLUMN IF NOT EXISTS "orgChartMaxLayerWidth" integer
        `)

        // Same fields on flobyte_plan_definition (the platform admin's
        // template-row table). When a platform is provisioned/upgraded to
        // a plan, the values from this table get copied onto its
        // flobyte_platform_plan row.
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "orgChartMaxDepth" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "orgChartMaxPositionsPerProject" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "orgChartMaxDirectReportsPerManager" integer
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_plan_definition"
            ADD COLUMN IF NOT EXISTS "orgChartMaxLayerWidth" integer
        `)

        // ── Org-wide monthly LLM budget on org_settings ──
        // bigint to avoid int4 overflow on high-spend platforms (~$21M ceiling).
        // monthlyBudgetCents = 0 means unlimited.
        await queryRunner.query(`
            ALTER TABLE "org_settings"
            ADD COLUMN IF NOT EXISTS "monthlyBudgetCents" bigint NOT NULL DEFAULT 0
        `)
        await queryRunner.query(`
            ALTER TABLE "org_settings"
            ADD COLUMN IF NOT EXISTS "monthlySpentCents" bigint NOT NULL DEFAULT 0
        `)
        await queryRunner.query(`
            ALTER TABLE "org_settings"
            ADD COLUMN IF NOT EXISTS "lastBudgetResetAt" TIMESTAMP WITH TIME ZONE
        `)

        // ── Decomposition rate-limit timestamp ──
        await queryRunner.query(`
            ALTER TABLE "org_position"
            ADD COLUMN IF NOT EXISTS "lastDecomposedAt" TIMESTAMP WITH TIME ZONE
        `)

        // ── Partial index for the per-project heartbeat fanout ──
        // Only includes positions that actually qualify for heartbeat dispatch.
        // Eliminates the full-table scan that the global tickAll() does today.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_org_position_project_heartbeat"
            ON "org_position" ("projectId", "status", "heartbeatIntervalSec")
            WHERE "heartbeatIntervalSec" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_org_position_project_heartbeat"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "lastDecomposedAt"`)
        await queryRunner.query(`ALTER TABLE "org_settings" DROP COLUMN IF EXISTS "lastBudgetResetAt"`)
        await queryRunner.query(`ALTER TABLE "org_settings" DROP COLUMN IF EXISTS "monthlySpentCents"`)
        await queryRunner.query(`ALTER TABLE "org_settings" DROP COLUMN IF EXISTS "monthlyBudgetCents"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "orgChartMaxLayerWidth"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "orgChartMaxDirectReportsPerManager"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "orgChartMaxPositionsPerProject"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "orgChartMaxDepth"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "orgChartMaxLayerWidth"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "orgChartMaxDirectReportsPerManager"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "orgChartMaxPositionsPerProject"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "orgChartMaxDepth"`)
    }
}
