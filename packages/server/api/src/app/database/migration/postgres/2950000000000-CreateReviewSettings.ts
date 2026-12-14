import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Per-project review settings. One row per project, set by the
 * operator from the Reviews page settings panel. Stores:
 *
 *  - The destination review URLs (Google / external / Facebook). Pasted
 *    once during setup; used both as fallback redirect targets when
 *    a customer skips the first-party form, and as one-tap deep-links
 *    on the post-submit "thanks, mind also sharing on Google?" page.
 *  - Display fields (businessName, logoUrl) used on the public
 *    capture form so the page feels branded.
 *  - SMS + email copy templates so operators can tweak the request
 *    message without a code change.
 *
 * No null-safety on URL fields — if you don't have a Google review
 * link yet, the post-submit page just won't show that button.
 */
export class CreateReviewSettings2950000000000 implements MigrationInterface {
    name = 'CreateReviewSettings2950000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "review_settings" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "businessName" character varying(256),
                "businessLogoUrl" text,
                "googleReviewUrl" text,
                "yelpReviewUrl" text,
                "facebookReviewUrl" text,
                "smsTemplate" text,
                "emailSubject" character varying(256),
                "emailBody" text,
                CONSTRAINT "pk_review_settings" PRIMARY KEY ("id"),
                CONSTRAINT "uq_review_settings_project" UNIQUE ("projectId")
            )
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "review_settings"`)
    }
}
