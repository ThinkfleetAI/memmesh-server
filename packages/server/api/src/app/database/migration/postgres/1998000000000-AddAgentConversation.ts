import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentConversation1998000000000 implements MigrationInterface {
    name = 'AddAgentConversation1998000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_conversation" (
                "id"                      VARCHAR(21) NOT NULL,
                "created"                 TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated"                 TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId"               VARCHAR(21) NOT NULL,
                "platformId"              VARCHAR NOT NULL,
                "type"                    VARCHAR NOT NULL DEFAULT 'CHAT',
                "title"                   VARCHAR NOT NULL,
                "status"                  VARCHAR NOT NULL DEFAULT 'ACTIVE',
                "participantPositionIds"  TEXT NOT NULL DEFAULT '[]',
                "initiatorPositionId"     VARCHAR(21),
                "agenda"                  TEXT,
                "summary"                 TEXT,
                "actionItems"             JSONB,
                "scheduledAt"             TIMESTAMP WITH TIME ZONE,
                "startedAt"               TIMESTAMP WITH TIME ZONE,
                "completedAt"             TIMESTAMP WITH TIME ZONE,
                "maxTurns"                INTEGER,
                "totalTokensUsed"         INTEGER DEFAULT 0,
                CONSTRAINT "pk_agent_conversation" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_conversation_project" ON "agent_conversation" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_conversation_type_status" ON "agent_conversation" ("projectId", "type", "status")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "conversation_message" (
                "id"                VARCHAR(21) NOT NULL,
                "created"           TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated"           TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "conversationId"    VARCHAR(21) NOT NULL,
                "senderPositionId"  VARCHAR(21),
                "role"              VARCHAR NOT NULL DEFAULT 'AGENT',
                "content"           TEXT NOT NULL,
                "tokenCount"        INTEGER,
                "metadata"          JSONB,
                CONSTRAINT "pk_conversation_message" PRIMARY KEY ("id"),
                CONSTRAINT "fk_conversation_message_conversation"
                    FOREIGN KEY ("conversationId")
                    REFERENCES "agent_conversation" ("id")
                    ON DELETE CASCADE
            )
        `)

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_conversation_message_conversation" ON "conversation_message" ("conversationId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_conversation_message_sender" ON "conversation_message" ("senderPositionId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_conversation_message_sender"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_conversation_message_conversation"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "conversation_message"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_conversation_type_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_conversation_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_conversation"`)
    }
}
