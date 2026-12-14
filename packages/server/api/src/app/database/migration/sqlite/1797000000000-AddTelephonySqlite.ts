import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddTelephonySqlite1797000000000 implements MigrationInterface {
    name = 'AddTelephonySqlite1797000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "phone_number" (
                "id" VARCHAR(21) NOT NULL PRIMARY KEY,
                "created" DATETIME NOT NULL DEFAULT (datetime('now')),
                "updated" DATETIME NOT NULL DEFAULT (datetime('now')),
                "platformId" VARCHAR(21) NOT NULL,
                "projectId" VARCHAR(21) NOT NULL,
                "twilioSid" VARCHAR(64) NOT NULL,
                "twilioSubaccountSid" VARCHAR(64) NOT NULL,
                "phoneNumber" VARCHAR(20) NOT NULL,
                "friendlyName" VARCHAR(128) NOT NULL,
                "capabilities" TEXT NOT NULL DEFAULT '[]',
                "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
                "monthlyPrice" VARCHAR(16) NOT NULL DEFAULT '0',
                "assignedChatbotId" VARCHAR(21) DEFAULT NULL,
                "country" VARCHAR(4) NOT NULL DEFAULT 'US',
                "locality" VARCHAR(128) DEFAULT NULL
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_phone_number_twilio_sid" ON "phone_number" ("twilioSid")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_phone_number_platform_id" ON "phone_number" ("platformId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_phone_number_project_id" ON "phone_number" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_phone_number_phone" ON "phone_number" ("phoneNumber")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_phone_number_chatbot_id" ON "phone_number" ("assignedChatbotId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "phone_number"`)
    }
}
