import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * M2 of the Intervo runtime port — adds the canvas-driven workflow
 * (agent_workflow) and the per-agent objective (agent_goal). Both are
 * one-row-per-chatbot for now; multi-version flow drafts can come
 * later.
 *
 * agent_workflow stores nodes + edges as JSONB (mirrors Intervo's
 * `orchestrationFlow` shape). agent_goal stores description +
 * entitiesRequired + successCriteria.
 */
export class AddAgentWorkflowAndGoalTables2530000000000 implements MigrationInterface {
    name = 'AddAgentWorkflowAndGoalTables2530000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_workflow" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "chatbotId" character varying(21) NOT NULL,
                "name" character varying(128) NOT NULL,
                "isActive" boolean NOT NULL DEFAULT true,
                "nodes" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "edges" jsonb NOT NULL DEFAULT '[]'::jsonb,
                CONSTRAINT "pk_agent_workflow" PRIMARY KEY ("id"),
                CONSTRAINT "uq_agent_workflow_chatbot_active" UNIQUE ("chatbotId")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_workflow_chatbot" ON "agent_workflow" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_workflow_project" ON "agent_workflow" ("projectId")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_goal" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "chatbotId" character varying(21) NOT NULL,
                "description" text NOT NULL,
                "entitiesRequired" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "successCriteria" jsonb,
                CONSTRAINT "pk_agent_goal" PRIMARY KEY ("id"),
                CONSTRAINT "uq_agent_goal_chatbot" UNIQUE ("chatbotId")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_goal_chatbot" ON "agent_goal" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_goal_project" ON "agent_goal" ("projectId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_goal"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_workflow"`)
    }
}
