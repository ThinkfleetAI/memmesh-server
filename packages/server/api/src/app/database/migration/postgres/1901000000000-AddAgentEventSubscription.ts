import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentEventSubscription1901000000000 implements MigrationInterface {
    name = 'AddAgentEventSubscription1901000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_event_subscription" (
                "id" varchar(21) NOT NULL,
                "created" timestamptz NOT NULL DEFAULT now(),
                "updated" timestamptz NOT NULL DEFAULT now(),
                "chatbotId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "platformId" varchar(21) NOT NULL,
                "eventType" varchar NOT NULL,
                "eventPattern" varchar,
                "messageTemplate" text NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "webhookToken" varchar,
                "webhookPath" varchar,
                "metadata" jsonb,
                CONSTRAINT "pk_agent_event_subscription" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_event_sub_chatbot" ON "agent_event_subscription" ("chatbotId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_event_sub_project_type" ON "agent_event_subscription" ("projectId", "eventType")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_agent_event_sub_webhook_path" ON "agent_event_subscription" ("webhookPath") WHERE "webhookPath" IS NOT NULL`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_event_sub_webhook_path"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_event_sub_project_type"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_event_sub_chatbot"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_event_subscription"`)
    }
}
