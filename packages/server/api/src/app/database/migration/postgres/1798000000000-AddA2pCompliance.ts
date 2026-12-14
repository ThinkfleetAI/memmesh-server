import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddA2pCompliance1798000000000 implements MigrationInterface {
    name = 'AddA2pCompliance1798000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Brand registration table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "a2p_brand_registration" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMPTZ NOT NULL DEFAULT now(),
                "updated" TIMESTAMPTZ NOT NULL DEFAULT now(),
                "platformId" VARCHAR(21) NOT NULL,
                "twilioTrustProductSid" VARCHAR(64) DEFAULT NULL,
                "twilioBrandSid" VARCHAR(64) DEFAULT NULL,
                "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
                "companyName" VARCHAR(256) NOT NULL,
                "ein" VARCHAR(20) NOT NULL,
                "einCountry" VARCHAR(4) NOT NULL DEFAULT 'US',
                "companyType" VARCHAR(20) NOT NULL,
                "street" VARCHAR(256) NOT NULL,
                "city" VARCHAR(128) NOT NULL,
                "state" VARCHAR(64) NOT NULL,
                "postalCode" VARCHAR(20) NOT NULL,
                "country" VARCHAR(4) NOT NULL DEFAULT 'US',
                "websiteUrl" TEXT DEFAULT NULL,
                "contactEmail" VARCHAR(256) NOT NULL,
                "contactPhone" VARCHAR(20) NOT NULL,
                "verticalType" VARCHAR(32) NOT NULL,
                "failureReason" TEXT DEFAULT NULL,
                CONSTRAINT "pk_a2p_brand_registration" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_a2p_brand_platform" ON "a2p_brand_registration" ("platformId")`)

        // A2P campaign table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "a2p_campaign" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMPTZ NOT NULL DEFAULT now(),
                "updated" TIMESTAMPTZ NOT NULL DEFAULT now(),
                "platformId" VARCHAR(21) NOT NULL,
                "brandRegistrationId" VARCHAR(21) NOT NULL,
                "twilioMessagingServiceSid" VARCHAR(64) DEFAULT NULL,
                "twilioCampaignSid" VARCHAR(64) DEFAULT NULL,
                "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
                "name" VARCHAR(256) NOT NULL,
                "useCase" VARCHAR(32) NOT NULL DEFAULT 'LOW_VOLUME',
                "description" VARCHAR(1024) NOT NULL,
                "sampleMessage1" VARCHAR(1024) NOT NULL,
                "sampleMessage2" VARCHAR(1024) DEFAULT NULL,
                "hasOptIn" BOOLEAN NOT NULL DEFAULT true,
                "hasOptOut" BOOLEAN NOT NULL DEFAULT true,
                "hasHelp" BOOLEAN NOT NULL DEFAULT true,
                "failureReason" TEXT DEFAULT NULL,
                CONSTRAINT "pk_a2p_campaign" PRIMARY KEY ("id"),
                CONSTRAINT "fk_a2p_campaign_brand" FOREIGN KEY ("brandRegistrationId")
                    REFERENCES "a2p_brand_registration"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_a2p_campaign_platform" ON "a2p_campaign" ("platformId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_a2p_campaign_brand" ON "a2p_campaign" ("brandRegistrationId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "a2p_campaign"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "a2p_brand_registration"`)
    }
}
