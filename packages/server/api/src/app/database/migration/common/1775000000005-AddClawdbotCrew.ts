import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddClawdbotCrew1775000000005 implements MigrationInterface {
    name = 'AddClawdbotCrew1775000000005'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Crew table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_crew" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "description" text,
                "leadChatbotId" varchar(21) NOT NULL,
                "status" varchar NOT NULL DEFAULT 'active',
                "createdBy" varchar NOT NULL,
                CONSTRAINT "fk_crew_lead_chatbot_id" FOREIGN KEY ("leadChatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_crew_project_id" ON "clawdbot_crew" ("projectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_crew_project_name" ON "clawdbot_crew" ("projectId", "name")`)

        // Crew member table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_crew_member" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "crewId" varchar(21) NOT NULL,
                "chatbotId" varchar(21) NOT NULL,
                "role" varchar NOT NULL,
                CONSTRAINT "fk_crew_member_crew_id" FOREIGN KEY ("crewId") REFERENCES "clawdbot_crew"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_crew_member_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_crew_member_crew_id" ON "clawdbot_crew_member" ("crewId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_crew_member_crew_chatbot" ON "clawdbot_crew_member" ("crewId", "chatbotId")`)

        // Crew execution table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_crew_execution" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "crewId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "userId" varchar NOT NULL,
                "objective" text NOT NULL,
                "status" varchar NOT NULL DEFAULT 'pending',
                "decomposition" jsonb,
                "totalTasks" integer NOT NULL DEFAULT 0,
                "completedTasks" integer NOT NULL DEFAULT 0,
                "failedTasks" integer NOT NULL DEFAULT 0,
                "blockedTasks" integer NOT NULL DEFAULT 0,
                "startedAt" TIMESTAMP WITH TIME ZONE,
                "completedAt" TIMESTAMP WITH TIME ZONE,
                "summary" text,
                "artifacts" jsonb,
                "errorMessage" text,
                "constraints" jsonb,
                "rootTaskId" varchar(21),
                CONSTRAINT "fk_crew_execution_crew_id" FOREIGN KEY ("crewId") REFERENCES "clawdbot_crew"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_crew_execution_crew_id" ON "clawdbot_crew_execution" ("crewId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_crew_execution_project_id" ON "clawdbot_crew_execution" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_crew_execution_status" ON "clawdbot_crew_execution" ("status")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_crew_execution_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_crew_execution_project_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_crew_execution_crew_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_crew_execution"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_crew_member_crew_chatbot"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_crew_member_crew_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_crew_member"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_crew_project_name"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_crew_project_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_crew"`)
    }
}
