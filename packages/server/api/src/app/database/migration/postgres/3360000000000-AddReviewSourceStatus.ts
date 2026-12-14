import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds `review_source_status` — per-(project, source) health record
 * for the review-sync pipeline. Existed implicitly in logs before but
 * with no persistent state we couldn't tell "this is broken" from
 * "this just hasn't run yet", and the sync handler kept spamming a
 * dead Google API every 15 minutes.
 *
 * Drives:
 *   - the GBP quota-blocked back-off (skip sync for 24h after a
 *     quota_limit_value=0 response)
 *   - the reviews-page banner that tells the operator to submit a
 *     quota request to Google + links them to the form
 *   - per-source health pills (extends to external/Facebook/etc when
 *     those adapters land)
 */
export class AddReviewSourceStatus3360000000000 implements MigrationInterface {
    name = 'AddReviewSourceStatus3360000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "review_source_status" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "source" character varying(32) NOT NULL,
                "status" character varying(32) NOT NULL DEFAULT 'pending',
                "statusReason" text,
                "lastSyncedAt" timestamp with time zone,
                "lastErrorAt" timestamp with time zone,
                "metadata" jsonb,
                CONSTRAINT "PK_review_source_status" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_review_source_status_project_source"
            ON "review_source_status" ("projectId", "source")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_review_source_status_platform"
            ON "review_source_status" ("platformId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_review_source_status_platform"`)
        await queryRunner.query(`DROP INDEX "idx_review_source_status_project_source"`)
        await queryRunner.query(`DROP TABLE "review_source_status"`)
    }
}
