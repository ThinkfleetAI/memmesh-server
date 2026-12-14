import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddVoiceCallSqlite2245000000000 implements MigrationInterface {
    name = 'AddVoiceCallSqlite2245000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "voice_call" (
                "id" varchar(21) NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "chatbotId" varchar(21) NOT NULL,
                "direction" varchar(16) NOT NULL,
                "fromNumber" varchar(32) NOT NULL,
                "toNumber" varchar(32) NOT NULL,
                "twilioCallSid" varchar(64),
                "status" varchar(32) NOT NULL DEFAULT 'queued',
                "startedAt" datetime,
                "answeredAt" datetime,
                "endedAt" datetime,
                "durationSeconds" integer,
                "recordingUrl" text,
                "transcript" text,
                "turns" text NOT NULL DEFAULT '[]',
                "errorReason" text,
                "context" text,
                PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_voice_call_platform" ON "voice_call" ("platformId")`)
        await queryRunner.query(`CREATE INDEX "idx_voice_call_project" ON "voice_call" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_voice_call_chatbot" ON "voice_call" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX "idx_voice_call_twilio_sid" ON "voice_call" ("twilioCallSid")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_voice_call_twilio_sid"`)
        await queryRunner.query(`DROP INDEX "idx_voice_call_chatbot"`)
        await queryRunner.query(`DROP INDEX "idx_voice_call_project"`)
        await queryRunner.query(`DROP INDEX "idx_voice_call_platform"`)
        await queryRunner.query(`DROP TABLE "voice_call"`)
    }
}
