import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 1 of the Rewards initiative. Adds:
 *   - `promotion` table — canonical promo code source-of-truth + redemption count
 *   - `redemptionFallbackUrl` column on `clawdbot_engagement_settings` —
 *     where the platform-served /api/v1/c/:code redirect endpoint sends
 *     customers after recording a redemption event
 *
 * The legacy `clawdbot_engagement_promotion` table (per-contact log of
 * promo codes that engagement rules sent) is intentionally retained.
 * The two coexist: legacy table keeps logging per-contact attempts;
 * this new table owns the code definition + global redemption count.
 *
 * Indexes:
 *   - (projectId, code) UNIQUE — the public /c/:code endpoint scopes
 *     lookup by project
 *   - (projectId, status) — admin listing paginates by status
 *   - (audienceContactId) — per-recipient code lookups
 */
export class AddPromotionAndRedemptionFallback3160000000000 implements MigrationInterface {
    name = 'AddPromotionAndRedemptionFallback3160000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "promotion" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "code" character varying(64) NOT NULL,
                "description" character varying(280),
                "discountType" character varying(32) NOT NULL,
                "discountValue" numeric(12, 4) NOT NULL,
                "currency" character varying(3) NOT NULL DEFAULT 'USD',
                "status" character varying(16) NOT NULL DEFAULT 'active',
                "validFrom" TIMESTAMP WITH TIME ZONE,
                "validUntil" TIMESTAMP WITH TIME ZONE,
                "maxRedemptions" integer,
                "maxRedemptionsPerContact" integer,
                "currentRedemptionCount" integer NOT NULL DEFAULT 0,
                "sourceType" character varying(32) NOT NULL DEFAULT 'manual',
                "sourceRefId" character varying(64),
                "audienceContactId" character varying(21),
                "fallbackUrl" character varying(1024),
                "metadata" jsonb,
                CONSTRAINT "PK_promotion" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_promotion_project_code"
            ON "promotion" ("projectId", "code")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_promotion_project_status"
            ON "promotion" ("projectId", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_promotion_audience_contact"
            ON "promotion" ("audienceContactId")
        `)

        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_settings"
            ADD COLUMN IF NOT EXISTS "redemptionFallbackUrl" character varying(1024)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_engagement_settings"
            DROP COLUMN IF EXISTS "redemptionFallbackUrl"
        `)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_promotion_audience_contact"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_promotion_project_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_promotion_project_code"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "promotion"`)
    }
}
