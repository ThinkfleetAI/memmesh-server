import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddEngagementRules2060000000001 implements MigrationInterface {
    name = 'AddEngagementRules2060000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_engagement_rule" (
                "id" varchar(21) PRIMARY KEY,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "chatbotId" varchar(21) NOT NULL REFERENCES "chatbot"("id") ON DELETE CASCADE,
                "name" varchar(200) NOT NULL,
                "description" text,
                "triggerConfig" jsonb NOT NULL,
                "contactFilter" jsonb NOT NULL,
                "actionConfig" jsonb NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "lastRunAt" TIMESTAMP WITH TIME ZONE,
                "nextRunAt" TIMESTAMP WITH TIME ZONE,
                "executionCount" integer NOT NULL DEFAULT 0,
                "createdById" varchar(21)
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_rule_project"
            ON "clawdbot_engagement_rule" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_rule_chatbot"
            ON "clawdbot_engagement_rule" ("chatbotId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_rule_enabled"
            ON "clawdbot_engagement_rule" ("projectId", "enabled")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_engagement_execution" (
                "id" varchar(21) PRIMARY KEY,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "engagementRuleId" varchar(21) NOT NULL REFERENCES "clawdbot_engagement_rule"("id") ON DELETE CASCADE,
                "projectId" varchar(21) NOT NULL,
                "status" varchar(50) NOT NULL DEFAULT 'running',
                "contactsTargeted" integer NOT NULL DEFAULT 0,
                "contactsReached" integer NOT NULL DEFAULT 0,
                "contactsConverted" integer NOT NULL DEFAULT 0,
                "errorMessage" text,
                "startedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "completedAt" TIMESTAMP WITH TIME ZONE,
                "executionDetails" jsonb
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_execution_rule"
            ON "clawdbot_engagement_execution" ("engagementRuleId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_engagement_execution_project"
            ON "clawdbot_engagement_execution" ("projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_engagement_execution"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_engagement_rule"`)
    }
}
