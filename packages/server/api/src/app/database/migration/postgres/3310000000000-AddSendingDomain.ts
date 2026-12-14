import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Add `sending_domain` table — tenant-verified outbound sending
 * domains for the managed messaging platform (SES today, designed
 * for future transport providers).
 *
 * Each tenant verifies one or more domains they want their campaigns
 * to send `from:`. We broker DKIM with SES and white-label the CNAMEs
 * through *.growth.thinkfleet.ai so SES is invisible to the tenant.
 *
 * Adds also: two new boolean columns on `campaign` for the smart
 * send-time and respect-channel-preference toggles introduced
 * alongside this work — Lattice pattern data now feeds dispatch
 * decisions and the toggles let operators opt in per-campaign.
 */
export class AddSendingDomain3310000000000 implements MigrationInterface {
    name = 'AddSendingDomain3310000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "sending_domain" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "domain" character varying(253) NOT NULL,
                "status" character varying(32) NOT NULL DEFAULT 'pending_verification',
                "provider" character varying(16) NOT NULL,
                "providerIdentityRef" character varying(253) NOT NULL,
                "dkimTokens" jsonb NOT NULL DEFAULT '[]',
                "customerDnsRecords" jsonb NOT NULL DEFAULT '[]',
                "internalDnsRecords" jsonb NOT NULL DEFAULT '[]',
                "verifiedAt" timestamp with time zone,
                "lastCheckedAt" timestamp with time zone,
                "failureReason" text,
                "isPrimary" boolean NOT NULL DEFAULT false,
                CONSTRAINT "PK_sending_domain" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE INDEX "idx_sending_domain_project_status"
            ON "sending_domain" ("projectId", "status")
        `)

        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_sending_domain_domain_unique"
            ON "sending_domain" ("domain")
        `)

        await queryRunner.query(`
            CREATE INDEX "idx_sending_domain_project_primary"
            ON "sending_domain" ("projectId", "isPrimary")
            WHERE "isPrimary" = true
        `)

        // Campaign toggles — smart send time + respect channel preference.
        // Defaults false so existing campaigns don't change behavior.
        await queryRunner.query(`
            ALTER TABLE "campaign"
            ADD COLUMN "useSmartSendTime" boolean NOT NULL DEFAULT false
        `)
        await queryRunner.query(`
            ALTER TABLE "campaign"
            ADD COLUMN "respectChannelPreference" boolean NOT NULL DEFAULT false
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "campaign" DROP COLUMN "respectChannelPreference"`)
        await queryRunner.query(`ALTER TABLE "campaign" DROP COLUMN "useSmartSendTime"`)
        await queryRunner.query(`DROP INDEX "idx_sending_domain_project_primary"`)
        await queryRunner.query(`DROP INDEX "idx_sending_domain_domain_unique"`)
        await queryRunner.query(`DROP INDEX "idx_sending_domain_project_status"`)
        await queryRunner.query(`DROP TABLE "sending_domain"`)
    }
}
