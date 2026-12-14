import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Email campaigns + per-recipient sends.
 *
 * Two tables:
 *   - email_campaign: bulk-send metadata (subject, body, recipient filter,
 *     aggregate counts updated as Resend webhook events arrive).
 *   - email_send: one row per recipient per send. campaignId is null for
 *     transactional sends (used by the Activepieces flow piece). Indexed
 *     by providerMessageId so incoming webhook events find their row in
 *     a single SELECT.
 */
export class AddEmailCampaigns2720000000000 implements MigrationInterface {
    name = 'AddEmailCampaigns2720000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "email_campaign" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(200) NOT NULL,
                "subject" varchar(200) NOT NULL,
                "body" text NOT NULL,
                "fromEmail" varchar(320),
                "fromName" varchar(200),
                "replyTo" varchar(320),
                "status" varchar(16) NOT NULL DEFAULT 'draft',
                "recipientFilter" jsonb NOT NULL DEFAULT '{}'::jsonb,
                "sendCount" integer NOT NULL DEFAULT 0,
                "deliveredCount" integer NOT NULL DEFAULT 0,
                "openCount" integer NOT NULL DEFAULT 0,
                "clickCount" integer NOT NULL DEFAULT 0,
                "bounceCount" integer NOT NULL DEFAULT 0,
                "failedCount" integer NOT NULL DEFAULT 0,
                "sentAt" TIMESTAMP WITH TIME ZONE,
                "errorMessage" text,
                "createdByUserId" varchar(21),
                CONSTRAINT "pk_email_campaign" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_email_campaign_project" ON "email_campaign" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_email_campaign_project_status" ON "email_campaign" ("projectId", "status")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "email_send" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "campaignId" varchar(21),
                "customerId" varchar(21),
                "toEmail" varchar(320) NOT NULL,
                "fromEmail" varchar(320) NOT NULL,
                "subject" varchar(200) NOT NULL,
                "providerMessageId" varchar(255),
                "status" varchar(16) NOT NULL DEFAULT 'queued',
                "sentAt" TIMESTAMP WITH TIME ZONE,
                "deliveredAt" TIMESTAMP WITH TIME ZONE,
                "openedAt" TIMESTAMP WITH TIME ZONE,
                "clickedAt" TIMESTAMP WITH TIME ZONE,
                "bouncedAt" TIMESTAMP WITH TIME ZONE,
                "errorMessage" text,
                "metadata" jsonb,
                CONSTRAINT "pk_email_send" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_email_send_campaign" ON "email_send" ("campaignId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_email_send_customer" ON "email_send" ("customerId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_email_send_provider_msg" ON "email_send" ("providerMessageId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_email_send_project" ON "email_send" ("projectId", "created")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "email_send"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "email_campaign"`)
    }
}
