import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds `throttleDays` to `review_settings` — minimum days between
 * review requests to the same customer. Prevents the engagement-rule
 * trigger from spamming a customer who already got a recent request
 * (e.g. 3 purchases in a week → currently 3 review requests). Null
 * column = use the system default (60 days).
 */
export class AddReviewSettingsThrottleDays3370000000000 implements MigrationInterface {
    name = 'AddReviewSettingsThrottleDays3370000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "review_settings"
            ADD COLUMN IF NOT EXISTS "throttleDays" integer DEFAULT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "review_settings" DROP COLUMN IF EXISTS "throttleDays"`)
    }
}
