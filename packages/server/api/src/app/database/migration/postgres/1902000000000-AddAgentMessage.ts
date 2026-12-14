import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentMessage1902000000000 implements MigrationInterface {
    name = 'AddAgentMessage1902000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_message" (
                "id" varchar(21) NOT NULL,
                "created" timestamptz NOT NULL DEFAULT now(),
                "updated" timestamptz NOT NULL DEFAULT now(),
                "fromChatbotId" varchar(21) NOT NULL,
                "toChatbotId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "platformId" varchar(21) NOT NULL,
                "content" text NOT NULL,
                "status" varchar NOT NULL DEFAULT 'PENDING',
                "responseContent" text,
                "replyToMessageId" varchar(21),
                "metadata" jsonb,
                CONSTRAINT "pk_agent_message" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_message_to_chatbot" ON "agent_message" ("toChatbotId", "status")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_message_from_chatbot" ON "agent_message" ("fromChatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_message_project" ON "agent_message" ("projectId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_message_project"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_message_from_chatbot"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_message_to_chatbot"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_message"`)
    }
}
