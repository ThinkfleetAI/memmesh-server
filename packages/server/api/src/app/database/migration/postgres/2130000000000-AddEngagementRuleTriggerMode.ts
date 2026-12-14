import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEngagementRuleTriggerMode2130000000000 implements MigrationInterface {
    name = 'AddEngagementRuleTriggerMode2130000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_rule"
            ADD COLUMN "triggerMode" varchar(16) NOT NULL DEFAULT 'manual'
        `)
        // Infer initial values: any rule whose triggerConfig declares a cron-like
        // schedule (SCHEDULE.cronExpression or ABSENCE.checkCronExpression) is
        // backfilled to 'cron'. Everything else stays at the 'manual' default.
        await queryRunner.query(`
            UPDATE "clawdbot_engagement_rule"
            SET "triggerMode" = 'cron'
            WHERE ("triggerConfig" ->> 'cronExpression') IS NOT NULL
               OR ("triggerConfig" ->> 'checkCronExpression') IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_rule" DROP COLUMN "triggerMode"
        `)
    }
}
