import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Smart review-request routing — adds:
 *   - `review_settings.routingStrategy` (nullable string): which
 *     strategy to use when picking a public-review platform for a
 *     4-5★ rating. Null = `google_only` (legacy default).
 *   - `review_request.routedPlatform` (nullable string): which
 *     platform the magic link actually drives to. Captured at send
 *     time so analytics can see distribution after the fact.
 */
export class AddReviewRoutingStrategy3380000000000 implements MigrationInterface {
    name = 'AddReviewRoutingStrategy3380000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "review_settings"
            ADD COLUMN IF NOT EXISTS "routingStrategy" varchar(32) DEFAULT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "review_request"
            ADD COLUMN IF NOT EXISTS "routedPlatform" varchar(16) DEFAULT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_review_request_project_routed"
            ON "review_request" ("projectId", "routedPlatform")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_review_request_project_routed"`)
        await queryRunner.query(`ALTER TABLE "review_request" DROP COLUMN IF EXISTS "routedPlatform"`)
        await queryRunner.query(`ALTER TABLE "review_settings" DROP COLUMN IF EXISTS "routingStrategy"`)
    }
}
