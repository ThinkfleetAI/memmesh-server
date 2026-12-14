import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Promotion records — flow writes these back after calling an external
 * promo system and delivering the message. We don't generate codes;
 * we just track the linkage so we can attribute conversions and
 * extract memory from redemption events.
 */
export class AddContactEngagementPromotion2090000000003 implements MigrationInterface {
    name = 'AddContactEngagementPromotion2090000000003'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_engagement_promotion" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "contactId" character varying(21) NOT NULL,
                "engagementExecutionId" character varying(21),
                "promoCode" character varying NOT NULL,
                "source" character varying(100),
                "discountType" character varying(50),
                "discountValue" decimal(12,2),
                "expiresAt" TIMESTAMP WITH TIME ZONE,
                "sentAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "redeemedAt" TIMESTAMP WITH TIME ZONE,
                "metadata" jsonb,
                CONSTRAINT "PK_clawdbot_engagement_promotion" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_promo_project"
            ON "clawdbot_engagement_promotion" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_promo_contact"
            ON "clawdbot_engagement_promotion" ("contactId", "sentAt")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_promo_code"
            ON "clawdbot_engagement_promotion" ("projectId", "promoCode")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_promo_execution"
            ON "clawdbot_engagement_promotion" ("engagementExecutionId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_engagement_promo_execution"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_engagement_promo_code"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_engagement_promo_contact"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_engagement_promo_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_engagement_promotion"`)
    }
}
