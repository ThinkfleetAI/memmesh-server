import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddVoiceCall2245000000000 implements MigrationInterface {
    name = 'AddVoiceCall2245000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "voice_call" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "chatbotId" character varying(21) NOT NULL,
                "direction" character varying(16) NOT NULL,
                "fromNumber" character varying(32) NOT NULL,
                "toNumber" character varying(32) NOT NULL,
                "twilioCallSid" character varying(64),
                "status" character varying(32) NOT NULL DEFAULT 'queued',
                "startedAt" TIMESTAMP WITH TIME ZONE,
                "answeredAt" TIMESTAMP WITH TIME ZONE,
                "endedAt" TIMESTAMP WITH TIME ZONE,
                "durationSeconds" integer,
                "recordingUrl" text,
                "transcript" text,
                "turns" jsonb NOT NULL DEFAULT '[]',
                "errorReason" text,
                "context" jsonb,
                CONSTRAINT "PK_voice_call" PRIMARY KEY ("id")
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
