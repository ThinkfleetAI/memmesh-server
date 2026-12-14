import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Reputation Autopilot — phase 1 (read path). Stores Google Business
 * Profile reviews locally so the platform can list, filter, and reply
 * without round-tripping GBP on every page load. Periodic sync job
 * upserts by (projectId, googleReviewName) so reply-status updates
 * + new reviews + edits flow through naturally.
 */
export class AddBusinessReviewTable2560000000000 implements MigrationInterface {
    name = 'AddBusinessReviewTable2560000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "business_review" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "googleReviewName" character varying(512) NOT NULL,
                "accountId" character varying(64) NOT NULL,
                "locationId" character varying(64) NOT NULL,
                "locationName" text,
                "reviewerName" character varying(256) NOT NULL,
                "reviewerProfilePhotoUri" text,
                "starRating" character varying(8) NOT NULL,
                "comment" text,
                "reviewCreateTime" TIMESTAMP WITH TIME ZONE NOT NULL,
                "reviewUpdateTime" TIMESTAMP WITH TIME ZONE NOT NULL,
                "replyComment" text,
                "replyUpdateTime" TIMESTAMP WITH TIME ZONE,
                "customerId" character varying(21),
                "metadata" jsonb,
                CONSTRAINT "pk_business_review" PRIMARY KEY ("id"),
                CONSTRAINT "uq_business_review_project_googlename" UNIQUE ("projectId", "googleReviewName")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_business_review_project" ON "business_review" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_business_review_project_create" ON "business_review" ("projectId", "reviewCreateTime")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_business_review_project_rating" ON "business_review" ("projectId", "starRating")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_business_review_project_location" ON "business_review" ("projectId", "locationId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "business_review"`)
    }
}
