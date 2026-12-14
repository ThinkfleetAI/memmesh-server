import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddChannelRuntime1782000000000 implements MigrationInterface {
    name = 'AddChannelRuntime1782000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add new columns to clawdbot_channel for webhook dispatch
        await queryRunner.query(`ALTER TABLE "clawdbot_channel" ADD COLUMN IF NOT EXISTS "webhookSecret" varchar`)
        await queryRunner.query(`ALTER TABLE "clawdbot_channel" ADD COLUMN IF NOT EXISTS "platformIdentifier" varchar`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_channel_type_platform" ON "clawdbot_channel" ("channelType", "platformIdentifier")`)

        // Create channel_message table for conversation history with channel context
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "channel_message" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "chatbotId" varchar(21) NOT NULL,
                "channelId" varchar(21),
                "sessionId" varchar NOT NULL,
                "senderId" varchar,
                "role" varchar NOT NULL,
                "content" text NOT NULL,
                "mediaUrls" jsonb,
                "threadId" varchar,
                "platformMessageId" varchar,
                "tokenEstimate" integer,
                "metadata" jsonb,
                CONSTRAINT "fk_channel_message_chatbot" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_channel_message_session" ON "channel_message" ("chatbotId", "sessionId", "created")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_channel_message_project" ON "channel_message" ("projectId")`)

        // Add heartbeat fields to chatbot table
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "heartbeatEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "heartbeatIntervalMinutes" integer DEFAULT 60`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "heartbeatPrompt" text`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "heartbeatActiveHoursStart" varchar`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "heartbeatActiveHoursEnd" varchar`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "heartbeatTimezone" varchar DEFAULT 'UTC'`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "heartbeatTargetChannelId" varchar(21)`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Remove heartbeat fields from chatbot
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "heartbeatTargetChannelId"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "heartbeatTimezone"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "heartbeatActiveHoursEnd"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "heartbeatActiveHoursStart"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "heartbeatPrompt"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "heartbeatIntervalMinutes"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "heartbeatEnabled"`)

        // Drop channel_message table
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_channel_message_project"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_channel_message_session"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "channel_message"`)

        // Remove new columns from clawdbot_channel
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_channel_type_platform"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_channel" DROP COLUMN IF EXISTS "platformIdentifier"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_channel" DROP COLUMN IF EXISTS "webhookSecret"`)
    }
}
