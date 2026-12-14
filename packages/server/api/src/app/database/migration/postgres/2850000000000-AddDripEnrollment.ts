import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * DripEnrollment — one row per (DRIP campaign, customer) pairing. The
 * drip worker tick polls "status='active' AND nextFireAt <= now()" and
 * walks each row forward through the campaign's step list.
 *
 * Unique on (campaignId, customerId) so re-running the audience resolver
 * for the same campaign is a no-op rather than duplicating enrollments.
 * Partial index on the due-now query keeps it small.
 */
export class AddDripEnrollment2850000000000 implements MigrationInterface {
    name = 'AddDripEnrollment2850000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "drip_enrollment" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "campaignId" varchar(21) NOT NULL,
                "customerId" varchar(21) NOT NULL,
                "enrolledAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "currentStep" integer NOT NULL DEFAULT 0,
                "status" varchar(16) NOT NULL DEFAULT 'active',
                "nextFireAt" TIMESTAMP WITH TIME ZONE,
                "lastFiredAt" TIMESTAMP WITH TIME ZONE,
                "metadata" jsonb,
                CONSTRAINT "pk_drip_enrollment" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_drip_enrollment_campaign_customer"
            ON "drip_enrollment" ("campaignId", "customerId")
        `)
        // Partial index for the worker tick — only active rows with a
        // pending next-fire-time. Keeps the index tiny even at scale.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_drip_enrollment_due"
            ON "drip_enrollment" ("nextFireAt")
            WHERE "status" = 'active' AND "nextFireAt" IS NOT NULL
        `)
        // Used by detail page enrollment counts ("how many actives /
        // completed for this campaign?").
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_drip_enrollment_campaign_status"
            ON "drip_enrollment" ("campaignId", "status")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "drip_enrollment"`)
    }
}
