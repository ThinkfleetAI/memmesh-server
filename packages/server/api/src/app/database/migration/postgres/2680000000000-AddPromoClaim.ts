import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Promo Claim — gated discount-code reveal entity.
 *
 * Public flow:
 *   1. Customer submits phone+email on a landing page promo block.
 *      Row is created with status=awaiting_verification. We hash a
 *      6-digit SMS code, send it via Twilio, set 10-min expiry.
 *   2. Customer enters the code. We compare hashes; if match (and
 *      attempts < 3 and not expired), we resolve the discount value
 *      (static or via syncFlowRunner), populate issuedCode, flip
 *      status=verified.
 *
 * Per-customer cap = 1 by default (enforced in service): we look up
 * by (landingPageId, blockId, phone) OR (landingPageId, blockId, email)
 * before insert and bail if a verified row already exists. Indexes
 * back the lookups; not unique constraints because we want to allow
 * retries on awaiting_verification rows.
 */
export class AddPromoClaim2680000000000 implements MigrationInterface {
    name = 'AddPromoClaim2680000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "promo_claim" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "landingPageId" varchar(21) NOT NULL,
                "blockId" varchar(64) NOT NULL,
                "phone" varchar(32) NOT NULL,
                "email" varchar(320) NOT NULL,
                "smsConsent" boolean NOT NULL DEFAULT false,
                "smsCodeHash" varchar(128),
                "smsCodeExpiresAt" TIMESTAMP WITH TIME ZONE,
                "smsAttempts" integer NOT NULL DEFAULT 0,
                "smsVerified" boolean NOT NULL DEFAULT false,
                "issuedCode" varchar(255),
                "issuedAt" TIMESTAMP WITH TIME ZONE,
                "customerId" varchar(21),
                "status" varchar(32) NOT NULL DEFAULT 'awaiting_verification',
                "ip" varchar(64),
                "userAgent" text,
                "metadata" jsonb,
                CONSTRAINT "pk_promo_claim" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_promo_claim_project" ON "promo_claim" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_promo_claim_landing_page" ON "promo_claim" ("landingPageId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_promo_claim_phone" ON "promo_claim" ("landingPageId", "blockId", "phone")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_promo_claim_email" ON "promo_claim" ("landingPageId", "blockId", "email")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_promo_claim_ip_recent" ON "promo_claim" ("ip", "created")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "promo_claim"`)
    }
}
