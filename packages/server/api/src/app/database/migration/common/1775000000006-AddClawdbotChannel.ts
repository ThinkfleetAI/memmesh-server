import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddClawdbotChannel1775000000006 implements MigrationInterface {
    name = 'AddClawdbotChannel1775000000006'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_channel" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "chatbotId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "channelType" varchar NOT NULL,
                "accountId" varchar,
                "isActive" boolean NOT NULL DEFAULT true,
                "config" jsonb,
                "credentials" text,
                "lastConnected" TIMESTAMP WITH TIME ZONE,
                "errorMessage" text,
                "metadata" jsonb,
                CONSTRAINT "fk_channel_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_channel_chatbot_id" ON "clawdbot_channel" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_channel_project_id" ON "clawdbot_channel" ("projectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_channel_chatbot_type_account" ON "clawdbot_channel" ("chatbotId", "channelType", "accountId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_channel_chatbot_type_account"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_channel_project_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_channel_chatbot_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_channel"`)
    }
}
