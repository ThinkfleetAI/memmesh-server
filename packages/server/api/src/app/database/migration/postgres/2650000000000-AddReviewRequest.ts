import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Reviews phase 2 — review-request system. Operator sends a customer
 * a "leave us a review" link via SMS. The link points at a hosted
 * landing page that shows a star picker:
 *
 * - 4–5 stars: redirect to the GBP "write a review" URL (good reviews
 *   become public).
 * - 1–3 stars: capture the feedback inline + email it to the operator
 *   (negative feedback stays private — operator gets a chance to
 *   respond before it hits Google).
 *
 * One row per request. token is the public, unguessable identifier
 * the customer sees in the SMS link.
 */
export class AddReviewRequest2650000000000 implements MigrationInterface {
    name = 'AddReviewRequest2650000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "review_request" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "customerId" varchar(21),
                "token" varchar(48) NOT NULL,
                "channel" varchar(20) NOT NULL,
                "phone" varchar(64),
                "email" varchar(320),
                "businessName" varchar(255),
                "gbpReviewUrl" text,
                "status" varchar(20) NOT NULL DEFAULT 'pending',
                "sentAt" TIMESTAMP WITH TIME ZONE,
                "viewedAt" TIMESTAMP WITH TIME ZONE,
                "respondedAt" TIMESTAMP WITH TIME ZONE,
                "starRating" integer,
                "feedback" text,
                "redirectedToGbp" boolean NOT NULL DEFAULT false,
                "errorMessage" text,
                "metadata" jsonb,
                CONSTRAINT "pk_review_request" PRIMARY KEY ("id"),
                CONSTRAINT "uq_review_request_token" UNIQUE ("token")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_review_request_project_created" ON "review_request" ("projectId", "created")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_review_request_customer" ON "review_request" ("customerId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "review_request"`)
    }
}
