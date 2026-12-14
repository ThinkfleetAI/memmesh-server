import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddTelephony1797000000000 implements MigrationInterface {
    name = 'AddTelephony1797000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Phone number table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "phone_number" (
                "id" VARCHAR(21) NOT NULL,
                "created" TIMESTAMPTZ NOT NULL DEFAULT now(),
                "updated" TIMESTAMPTZ NOT NULL DEFAULT now(),
                "platformId" VARCHAR(21) NOT NULL,
                "projectId" VARCHAR(21) NOT NULL,
                "twilioSid" VARCHAR(64) NOT NULL,
                "twilioSubaccountSid" VARCHAR(64) NOT NULL,
                "phoneNumber" VARCHAR(20) NOT NULL,
                "friendlyName" VARCHAR(128) NOT NULL,
                "capabilities" JSONB NOT NULL DEFAULT '[]',
                "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
                "monthlyPrice" VARCHAR(16) NOT NULL DEFAULT '0',
                "assignedChatbotId" VARCHAR(21) DEFAULT NULL,
                "country" VARCHAR(4) NOT NULL DEFAULT 'US',
                "locality" VARCHAR(128) DEFAULT NULL,
                CONSTRAINT "pk_phone_number" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_phone_number_twilio_sid" ON "phone_number" ("twilioSid")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_phone_number_platform_id" ON "phone_number" ("platformId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_phone_number_project_id" ON "phone_number" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_phone_number_phone" ON "phone_number" ("phoneNumber")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_phone_number_chatbot_id" ON "phone_number" ("assignedChatbotId")`)

        // Billing columns for telephony on flobyte_platform_plan
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "twilioSubaccountSid" VARCHAR(64) DEFAULT NULL`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "twilioSubaccountAuthToken" TEXT DEFAULT NULL`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "phoneNumbersLimit" INTEGER DEFAULT NULL`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "includedSmsCredits" INTEGER NOT NULL DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "smsCreditsUsedThisMonth" INTEGER NOT NULL DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "lastSmsResetDate" TIMESTAMPTZ DEFAULT NULL`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "includedVoiceMinutes" INTEGER NOT NULL DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "voiceMinutesUsedThisMonth" INTEGER NOT NULL DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "lastVoiceResetDate" TIMESTAMPTZ DEFAULT NULL`)

        // Plan definition columns
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "phoneNumbersLimit" INTEGER DEFAULT NULL`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "includedSmsCredits" INTEGER NOT NULL DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" ADD COLUMN IF NOT EXISTS "includedVoiceMinutes" INTEGER NOT NULL DEFAULT 0`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "phone_number"`)

        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "twilioSubaccountSid"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "twilioSubaccountAuthToken"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "phoneNumbersLimit"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "includedSmsCredits"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "smsCreditsUsedThisMonth"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "lastSmsResetDate"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "includedVoiceMinutes"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "voiceMinutesUsedThisMonth"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "lastVoiceResetDate"`)

        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "phoneNumbersLimit"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "includedSmsCredits"`)
        await queryRunner.query(`ALTER TABLE "flobyte_plan_definition" DROP COLUMN IF EXISTS "includedVoiceMinutes"`)
    }
}
