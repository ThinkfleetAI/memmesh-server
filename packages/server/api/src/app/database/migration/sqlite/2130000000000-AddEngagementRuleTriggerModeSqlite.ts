import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEngagementRuleTriggerModeSqlite2130000000000 implements MigrationInterface {
    name = 'AddEngagementRuleTriggerModeSqlite2130000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // SQLite does not have an engagement-rule table created in dev today
        // (no prior sqlite engagement migration registered), so guard the
        // ALTER behind a table-exists check to keep this migration idempotent
        // in environments where the table never came into being.
        const tableExists = await queryRunner.hasTable('clawdbot_engagement_rule')
        if (!tableExists) {
            return
        }
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_rule"
            ADD COLUMN "triggerMode" varchar(16) NOT NULL DEFAULT 'manual'
        `)
        // Infer initial values: any rule whose triggerConfig JSON contains a
        // cron-like schedule field gets backfilled to 'cron'. SQLite has no
        // native JSON operators we can rely on across versions, so use LIKE
        // against the serialized JSON text — good enough for the dev/test
        // environments SQLite is used for.
        await queryRunner.query(`
            UPDATE "clawdbot_engagement_rule"
            SET "triggerMode" = 'cron'
            WHERE "triggerConfig" LIKE '%"cronExpression"%'
               OR "triggerConfig" LIKE '%"checkCronExpression"%'
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const tableExists = await queryRunner.hasTable('clawdbot_engagement_rule')
        if (!tableExists) {
            return
        }
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_rule" DROP COLUMN "triggerMode"
        `)
    }
}
