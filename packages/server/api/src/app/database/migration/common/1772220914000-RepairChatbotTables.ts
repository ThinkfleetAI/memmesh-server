import { MigrationInterface, QueryRunner } from 'typeorm'

export class RepairChatbotTables1772220914000 implements MigrationInterface {
    name = 'RepairChatbotTables1772220914000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Drop legacy columns from old chatbot schema (1694902537040-Chatbot)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "type"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "displayName"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "dataSources"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "prompt"`)

        // Repair chatbot table - add missing columns
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "projectId" varchar(21) NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "name" varchar NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "description" text`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "systemPrompt" text NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "aiProvider" varchar NOT NULL DEFAULT 'openai'`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "modelName" varchar NOT NULL DEFAULT 'gpt-4o'`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "connectionId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "greeting" text`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "appearance" jsonb`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "status" varchar NOT NULL DEFAULT 'DISABLED'`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "visibilityStatus" varchar NOT NULL DEFAULT 'PUBLIC'`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "advancedFlowId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "metadata" jsonb`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`)

        // Add FKs using DO blocks (PostgreSQL subtransaction handles "already exists" gracefully)
        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "chatbot" ADD CONSTRAINT "fk_chatbot_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "chatbot" ADD CONSTRAINT "fk_chatbot_connection_id" FOREIGN KEY ("connectionId") REFERENCES "app_connection"("id") ON DELETE SET NULL; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "chatbot" ADD CONSTRAINT "fk_chatbot_advanced_flow_id" FOREIGN KEY ("advancedFlowId") REFERENCES "flow"("id") ON DELETE SET NULL; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_project_id" ON "chatbot" ("projectId")`)

        // Repair chatbot_tool table
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "chatbotId" varchar(21) NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "projectId" varchar(21) NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "type" varchar NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "displayName" varchar NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "description" text`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "enabled" boolean NOT NULL DEFAULT true`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "pieceName" varchar`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "pieceVersion" varchar`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "actionName" varchar`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "connectionId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "shadowFlowId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "flowId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "mcpServerUrl" varchar`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "mcpProtocol" varchar`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "mcpAuthConfig" jsonb`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "dataSchema" jsonb`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`)
        await queryRunner.query(`ALTER TABLE "chatbot_tool" ADD COLUMN IF NOT EXISTS "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`)

        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "chatbot_tool" ADD CONSTRAINT "fk_chatbot_tool_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "chatbot_tool" ADD CONSTRAINT "fk_chatbot_tool_shadow_flow_id" FOREIGN KEY ("shadowFlowId") REFERENCES "flow"("id") ON DELETE SET NULL; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "chatbot_tool" ADD CONSTRAINT "fk_chatbot_tool_connection_id" FOREIGN KEY ("connectionId") REFERENCES "app_connection"("id") ON DELETE SET NULL; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "chatbot_tool" ADD CONSTRAINT "fk_chatbot_tool_flow_id" FOREIGN KEY ("flowId") REFERENCES "flow"("id") ON DELETE SET NULL; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_tool_chatbot_id" ON "chatbot_tool" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_tool_project_id" ON "chatbot_tool" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_tool_shadow_flow_id" ON "chatbot_tool" ("shadowFlowId")`)

        // Repair chatbot_conversation table
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "chatbotId" varchar(21) NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "sessionId" varchar NOT NULL DEFAULT ''`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "messages" jsonb NOT NULL DEFAULT '[]'`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "collectedData" jsonb`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "status" varchar NOT NULL DEFAULT 'ACTIVE'`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`)
        await queryRunner.query(`ALTER TABLE "chatbot_conversation" ADD COLUMN IF NOT EXISTS "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`)

        await queryRunner.query(`DO $$ BEGIN ALTER TABLE "chatbot_conversation" ADD CONSTRAINT "fk_chatbot_conversation_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_chatbot_conversation_chatbot_session" ON "chatbot_conversation" ("chatbotId", "sessionId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_chatbot_conversation_chatbot_id" ON "chatbot_conversation" ("chatbotId")`)
    }

    public async down(): Promise<void> {
        // No-op: this is a repair migration, the original migration handles teardown
    }
}
