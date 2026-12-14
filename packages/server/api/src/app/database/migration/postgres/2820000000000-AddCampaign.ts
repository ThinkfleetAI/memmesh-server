import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Channel-agnostic Campaign entity. Replaces the legacy email_campaign
 * table over time — but added alongside for now so existing campaigns
 * keep working. A future data migration will fold email_campaign rows
 * forward.
 *
 * `campaign` holds the operator-authored config (template + audience +
 * schedule + compliance + sending). `campaign_recipient` is the
 * audience snapshot taken at send time + per-recipient delivery
 * tracking. Both bulky JSONB fields stay denormalized for query speed.
 */
export class AddCampaign2820000000000 implements MigrationInterface {
    name = 'AddCampaign2820000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "campaign" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(255) NOT NULL,
                "status" varchar(16) NOT NULL DEFAULT 'draft',
                "channel" varchar(16) NOT NULL,
                "templateId" varchar(21),
                "audience" jsonb NOT NULL,
                "schedule" jsonb NOT NULL,
                "compliance" jsonb NOT NULL,
                "sending" jsonb NOT NULL,
                "metrics" jsonb NOT NULL DEFAULT '{}',
                "scheduledAt" TIMESTAMP WITH TIME ZONE,
                "startedAt" TIMESTAMP WITH TIME ZONE,
                "completedAt" TIMESTAMP WITH TIME ZONE,
                "lastError" text,
                "createdByUserId" varchar(21),
                CONSTRAINT "pk_campaign" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_campaign_project_status"
            ON "campaign" ("projectId", "status")
        `)
        // Used by the scheduler tick — "what scheduled campaigns are due
        // before now?". Partial index keeps it small.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_campaign_due_scheduled"
            ON "campaign" ("scheduledAt")
            WHERE "scheduledAt" IS NOT NULL AND "status" = 'scheduled'
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_campaign_template"
            ON "campaign" ("templateId")
            WHERE "templateId" IS NOT NULL
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "campaign_recipient" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "campaignId" varchar(21) NOT NULL,
                "customerId" varchar(21),
                "leadProfileId" varchar(21),
                "channel" varchar(16) NOT NULL,
                "identifier" varchar(255) NOT NULL,
                "status" varchar(24) NOT NULL DEFAULT 'pending',
                "providerMessageId" varchar(255),
                "scheduledFor" TIMESTAMP WITH TIME ZONE,
                "sentAt" TIMESTAMP WITH TIME ZONE,
                "deliveredAt" TIMESTAMP WITH TIME ZONE,
                "openedAt" TIMESTAMP WITH TIME ZONE,
                "clickedAt" TIMESTAMP WITH TIME ZONE,
                "repliedAt" TIMESTAMP WITH TIME ZONE,
                "failedAt" TIMESTAMP WITH TIME ZONE,
                "errorMessage" text,
                "metadata" jsonb,
                CONSTRAINT "pk_campaign_recipient" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_campaign_recipient_campaign_status"
            ON "campaign_recipient" ("campaignId", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_campaign_recipient_project_customer"
            ON "campaign_recipient" ("projectId", "customerId")
            WHERE "customerId" IS NOT NULL
        `)
        // Provider webhook lookup — Resend/Twilio events arrive carrying
        // the provider's message id; we patch the recipient row by it.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_campaign_recipient_provider_message"
            ON "campaign_recipient" ("providerMessageId")
            WHERE "providerMessageId" IS NOT NULL
        `)
        // Recipient-specific scheduled sends (drip + quiet-hours-deferred).
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_campaign_recipient_scheduled"
            ON "campaign_recipient" ("scheduledFor", "status")
            WHERE "scheduledFor" IS NOT NULL AND "status" IN ('pending', 'deferred')
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "campaign_recipient"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "campaign"`)
    }
}
