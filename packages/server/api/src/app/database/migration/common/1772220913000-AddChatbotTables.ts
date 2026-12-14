import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddChatbotTables1772220913000 implements MigrationInterface {
    name = 'AddChatbotTables1772220913000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "chatbot" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "description" text,
                "systemPrompt" text NOT NULL,
                "aiProvider" varchar NOT NULL,
                "modelName" varchar NOT NULL,
                "connectionId" varchar(21),
                "greeting" text,
                "appearance" jsonb,
                "status" varchar NOT NULL DEFAULT 'DISABLED',
                "visibilityStatus" varchar NOT NULL DEFAULT 'PUBLIC',
                "advancedFlowId" varchar(21),
                "metadata" jsonb,
                CONSTRAINT "fk_chatbot_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_chatbot_connection_id" FOREIGN KEY ("connectionId") REFERENCES "app_connection"("id") ON DELETE SET NULL,
                CONSTRAINT "fk_chatbot_advanced_flow_id" FOREIGN KEY ("advancedFlowId") REFERENCES "flow"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_project_id" ON "chatbot" ("projectId")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "chatbot_tool" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "chatbotId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "type" varchar NOT NULL,
                "displayName" varchar NOT NULL,
                "description" text,
                "enabled" boolean NOT NULL DEFAULT true,
                "pieceName" varchar,
                "pieceVersion" varchar,
                "actionName" varchar,
                "connectionId" varchar(21),
                "shadowFlowId" varchar(21),
                "flowId" varchar(21),
                "mcpServerUrl" varchar,
                "mcpProtocol" varchar,
                "mcpAuthConfig" jsonb,
                "dataSchema" jsonb,
                CONSTRAINT "fk_chatbot_tool_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_chatbot_tool_shadow_flow_id" FOREIGN KEY ("shadowFlowId") REFERENCES "flow"("id") ON DELETE SET NULL,
                CONSTRAINT "fk_chatbot_tool_connection_id" FOREIGN KEY ("connectionId") REFERENCES "app_connection"("id") ON DELETE SET NULL,
                CONSTRAINT "fk_chatbot_tool_flow_id" FOREIGN KEY ("flowId") REFERENCES "flow"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_tool_chatbot_id" ON "chatbot_tool" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_tool_project_id" ON "chatbot_tool" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_tool_shadow_flow_id" ON "chatbot_tool" ("shadowFlowId")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "chatbot_conversation" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "chatbotId" varchar(21) NOT NULL,
                "sessionId" varchar NOT NULL,
                "messages" jsonb NOT NULL DEFAULT '[]',
                "collectedData" jsonb,
                "status" varchar NOT NULL DEFAULT 'ACTIVE',
                CONSTRAINT "fk_chatbot_conversation_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE,
                CONSTRAINT "uq_chatbot_conversation_chatbot_session" UNIQUE ("chatbotId", "sessionId")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_conversation_chatbot_id" ON "chatbot_conversation" ("chatbotId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chatbot_conversation_chatbot_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_conversation"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chatbot_tool_shadow_flow_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chatbot_tool_project_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chatbot_tool_chatbot_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_tool"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chatbot_project_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "chatbot"`)
    }
}
