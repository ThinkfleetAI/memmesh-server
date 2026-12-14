import { MigrationInterface, QueryRunner } from 'typeorm'

export class ExpandA2pComplianceFields1802000000000 implements MigrationInterface {
    name = 'ExpandA2pComplianceFields1802000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Brand registration: add new columns
        await queryRunner.query(`
            ALTER TABLE "a2p_brand_registration"
            ADD COLUMN IF NOT EXISTS "twilioCustomerProfileSid" VARCHAR,
            ADD COLUMN IF NOT EXISTS "businessRegionsOfOperation" VARCHAR(64) DEFAULT 'USA_AND_CANADA',
            ADD COLUMN IF NOT EXISTS "streetSecondary" VARCHAR(256),
            ADD COLUMN IF NOT EXISTS "socialMediaUrl" VARCHAR,
            ADD COLUMN IF NOT EXISTS "contactFirstName" VARCHAR(128) DEFAULT '',
            ADD COLUMN IF NOT EXISTS "contactLastName" VARCHAR(128) DEFAULT '',
            ADD COLUMN IF NOT EXISTS "contactBusinessTitle" VARCHAR(128) DEFAULT '',
            ADD COLUMN IF NOT EXISTS "contactJobPosition" VARCHAR(32) DEFAULT 'Other',
            ADD COLUMN IF NOT EXISTS "stockExchange" VARCHAR(32),
            ADD COLUMN IF NOT EXISTS "stockTicker" VARCHAR(16)
        `)

        // Migrate old contactEmail/contactPhone single-name fields
        // (they stay as-is, new first/last name fields are added alongside)

        // Campaign: add new columns, remove old ones
        await queryRunner.query(`
            ALTER TABLE "a2p_campaign"
            ADD COLUMN IF NOT EXISTS "messageFlow" VARCHAR(4096) DEFAULT '',
            ADD COLUMN IF NOT EXISTS "hasEmbeddedLinks" BOOLEAN DEFAULT false,
            ADD COLUMN IF NOT EXISTS "hasEmbeddedPhone" BOOLEAN DEFAULT false,
            ADD COLUMN IF NOT EXISTS "optInMessage" VARCHAR(1024) DEFAULT 'You have opted in to receive messages.',
            ADD COLUMN IF NOT EXISTS "optInKeywords" VARCHAR(256) DEFAULT 'START, YES',
            ADD COLUMN IF NOT EXISTS "optOutMessage" VARCHAR(1024) DEFAULT 'Reply STOP to opt out.',
            ADD COLUMN IF NOT EXISTS "optOutKeywords" VARCHAR(256) DEFAULT 'STOP, UNSUBSCRIBE',
            ADD COLUMN IF NOT EXISTS "helpMessage" VARCHAR(1024) DEFAULT 'Reply HELP for assistance.',
            ADD COLUMN IF NOT EXISTS "helpKeywords" VARCHAR(256) DEFAULT 'HELP, INFO'
        `)

        // Increase description column size
        await queryRunner.query(`
            ALTER TABLE "a2p_campaign"
            ALTER COLUMN "description" TYPE VARCHAR(4096)
        `)

        // Remove old boolean columns
        await queryRunner.query(`
            ALTER TABLE "a2p_campaign"
            DROP COLUMN IF EXISTS "hasOptIn",
            DROP COLUMN IF EXISTS "hasOptOut",
            DROP COLUMN IF EXISTS "hasHelp"
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Campaign: restore old columns, remove new ones
        await queryRunner.query(`
            ALTER TABLE "a2p_campaign"
            ADD COLUMN IF NOT EXISTS "hasOptIn" BOOLEAN DEFAULT true,
            ADD COLUMN IF NOT EXISTS "hasOptOut" BOOLEAN DEFAULT true,
            ADD COLUMN IF NOT EXISTS "hasHelp" BOOLEAN DEFAULT true
        `)
        await queryRunner.query(`
            ALTER TABLE "a2p_campaign"
            DROP COLUMN IF EXISTS "messageFlow",
            DROP COLUMN IF EXISTS "hasEmbeddedLinks",
            DROP COLUMN IF EXISTS "hasEmbeddedPhone",
            DROP COLUMN IF EXISTS "optInMessage",
            DROP COLUMN IF EXISTS "optInKeywords",
            DROP COLUMN IF EXISTS "optOutMessage",
            DROP COLUMN IF EXISTS "optOutKeywords",
            DROP COLUMN IF EXISTS "helpMessage",
            DROP COLUMN IF EXISTS "helpKeywords"
        `)

        // Brand: remove new columns
        await queryRunner.query(`
            ALTER TABLE "a2p_brand_registration"
            DROP COLUMN IF EXISTS "twilioCustomerProfileSid",
            DROP COLUMN IF EXISTS "businessRegionsOfOperation",
            DROP COLUMN IF EXISTS "streetSecondary",
            DROP COLUMN IF EXISTS "socialMediaUrl",
            DROP COLUMN IF EXISTS "contactFirstName",
            DROP COLUMN IF EXISTS "contactLastName",
            DROP COLUMN IF EXISTS "contactBusinessTitle",
            DROP COLUMN IF EXISTS "contactJobPosition",
            DROP COLUMN IF EXISTS "stockExchange",
            DROP COLUMN IF EXISTS "stockTicker"
        `)
    }
}
