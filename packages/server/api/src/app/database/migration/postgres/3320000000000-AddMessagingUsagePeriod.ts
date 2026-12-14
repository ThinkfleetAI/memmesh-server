import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds `messaging_usage_period` — per-platform per-month counter of
 * messages dispatched, mirroring the Stripe meter events. Powers the
 * tenant-facing "current period usage vs plan quota" dashboard
 * without round-tripping Stripe's usage-records API on every load.
 *
 * Schema:
 *   - `(platformId, period, meter)` is unique — increments upsert.
 *   - `units` is numeric(18,4) so SMS segments + voice minutes (decimal)
 *     both fit precisely; serialized as `number` in TS land since
 *     realistic monthly totals stay well within Number.MAX_SAFE_INTEGER.
 */
export class AddMessagingUsagePeriod3320000000000 implements MigrationInterface {
    name = 'AddMessagingUsagePeriod3320000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "messaging_usage_period" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "period" character varying(7) NOT NULL,
                "meter" character varying(64) NOT NULL,
                "units" numeric(18,4) NOT NULL DEFAULT 0,
                CONSTRAINT "PK_messaging_usage_period" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_messaging_usage_unique"
            ON "messaging_usage_period" ("platformId", "period", "meter")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_messaging_usage_platform_period"
            ON "messaging_usage_period" ("platformId", "period")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_messaging_usage_platform_period"`)
        await queryRunner.query(`DROP INDEX "idx_messaging_usage_unique"`)
        await queryRunner.query(`DROP TABLE "messaging_usage_period"`)
    }
}
