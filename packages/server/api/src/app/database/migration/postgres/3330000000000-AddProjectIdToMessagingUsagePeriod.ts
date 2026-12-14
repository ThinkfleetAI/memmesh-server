import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add `projectId` to `messaging_usage_period` so the dashboard can
 * break down monthly send volume by project. Nullable so existing
 * rows (written by the platform-level rollup) survive — new rows
 * include the project id when the caller has one.
 *
 * The unique index is widened to include `projectId`; the
 * `(platformId, period, meter)` ROW-level lookup is replaced with
 * `(platformId, projectId, period, meter)` UPSERT semantics. The
 * platform-level summary aggregates across rows; per-project
 * breakdown reads them directly.
 */
export class AddProjectIdToMessagingUsagePeriod3330000000000 implements MigrationInterface {
    name = 'AddProjectIdToMessagingUsagePeriod3330000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "messaging_usage_period" ADD COLUMN "projectId" character varying(21)`)
        // Replace the (platformId, period, meter) unique index with one
        // that includes projectId. Existing rows keep a NULL projectId,
        // which is still unique under Postgres NULLS DISTINCT semantics
        // (the default), so the migration is safe to apply mid-flight.
        await queryRunner.query(`DROP INDEX "idx_messaging_usage_unique"`)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_messaging_usage_unique"
            ON "messaging_usage_period" ("platformId", "projectId", "period", "meter")
            NULLS NOT DISTINCT
        `)
        // Extra index for the per-project breakdown read path.
        await queryRunner.query(`
            CREATE INDEX "idx_messaging_usage_platform_project_period"
            ON "messaging_usage_period" ("platformId", "projectId", "period")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_messaging_usage_platform_project_period"`)
        await queryRunner.query(`DROP INDEX "idx_messaging_usage_unique"`)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_messaging_usage_unique"
            ON "messaging_usage_period" ("platformId", "period", "meter")
        `)
        await queryRunner.query(`ALTER TABLE "messaging_usage_period" DROP COLUMN "projectId"`)
    }
}
