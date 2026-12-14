import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M1 of the Intervo runtime port — adds the per-chatbot stage list
 * (agent_stage) and per-conversation orchestration state
 * (conversation_state).
 *
 * Stages are seeded with the SalesGPT 8-stage default at chatbot create
 * time (handled in code, not in this migration). conversation_state is
 * created lazily on first turn of each conversation.
 *
 * Both tables stay independent of chatbot_conversation so the
 * high-frequency state updates don't rewrite the conversation messages
 * jsonb every turn.
 */
export class AddAgentOrchestrationTables2520000000000 implements MigrationInterface {
    name = 'AddAgentOrchestrationTables2520000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // agent_stage — per-chatbot ordered conversation phases
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_stage" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "chatbotId" character varying(21) NOT NULL,
                "sortOrder" integer NOT NULL,
                "stageKey" character varying(32) NOT NULL,
                "title" character varying(128) NOT NULL,
                "instruction" text NOT NULL,
                "allowedToolNames" jsonb,
                "isTerminal" boolean NOT NULL DEFAULT false,
                CONSTRAINT "pk_agent_stage" PRIMARY KEY ("id"),
                CONSTRAINT "uq_agent_stage_chatbot_key" UNIQUE ("chatbotId", "stageKey")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_stage_chatbot_sort" ON "agent_stage" ("chatbotId", "sortOrder")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_stage_project" ON "agent_stage" ("projectId")`)

        // conversation_state — per-conversation runtime state
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "conversation_state" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "conversationId" character varying(21) NOT NULL,
                "chatbotId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "currentStageId" character varying(21),
                "currentStageKey" character varying(32),
                "currentNodeId" character varying(64),
                "phase" character varying(16) NOT NULL DEFAULT 'start',
                "entitiesCollected" jsonb NOT NULL DEFAULT '{}'::jsonb,
                "entitiesRequired" jsonb NOT NULL DEFAULT '{}'::jsonb,
                "goalProgress" jsonb,
                "goalStatus" character varying(16) NOT NULL DEFAULT 'in_progress',
                "lastTurnAt" TIMESTAMP WITH TIME ZONE,
                "metadata" jsonb,
                CONSTRAINT "pk_conversation_state" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_conversation_state_conversation" ON "conversation_state" ("conversationId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_conversation_state_chatbot" ON "conversation_state" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_conversation_state_project" ON "conversation_state" ("projectId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "conversation_state"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_stage"`)
    }
}
