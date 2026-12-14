import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddCrewProjects1779000000000 implements MigrationInterface {
    name = 'AddCrewProjects1779000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // crew_project table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "crew_project" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "crewId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "description" text,
                "status" varchar NOT NULL DEFAULT 'active',
                "createdBy" varchar NOT NULL,
                CONSTRAINT "fk_crew_project_crew_id" FOREIGN KEY ("crewId") REFERENCES "clawdbot_crew"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_crew_project_crew_id" ON "crew_project" ("crewId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_crew_project_crew_name" ON "crew_project" ("crewId", "name")`)

        // project_board_column table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "project_board_column" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "description" text,
                "position" integer NOT NULL DEFAULT 0,
                "color" varchar,
                "icon" varchar,
                "ownerChatbotId" varchar(21),
                "prompt" text,
                "expectedOutput" text,
                "requiredOutcomes" jsonb,
                "statusMapping" varchar,
                "isDefault" boolean NOT NULL DEFAULT false,
                CONSTRAINT "fk_board_column_project_id" FOREIGN KEY ("projectId") REFERENCES "crew_project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_board_column_owner_chatbot" FOREIGN KEY ("ownerChatbotId") REFERENCES "chatbot"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_board_column_project" ON "project_board_column" ("projectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_board_column_project_name" ON "project_board_column" ("projectId", "name")`)

        // crew_project_task table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "crew_project_task" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "columnId" varchar(21),
                "title" varchar NOT NULL,
                "description" text,
                "assignedChatbotId" varchar(21),
                "status" varchar NOT NULL DEFAULT 'open',
                "priority" varchar NOT NULL DEFAULT 'medium',
                "position" integer NOT NULL DEFAULT 0,
                "deliverables" text,
                "createdBy" varchar NOT NULL,
                CONSTRAINT "fk_project_task_project_id" FOREIGN KEY ("projectId") REFERENCES "crew_project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_project_task_column_id" FOREIGN KEY ("columnId") REFERENCES "project_board_column"("id") ON DELETE SET NULL,
                CONSTRAINT "fk_project_task_assigned_chatbot" FOREIGN KEY ("assignedChatbotId") REFERENCES "chatbot"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_project_task_project" ON "crew_project_task" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_project_task_column" ON "crew_project_task" ("columnId")`)

        // task_column_log table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "task_column_log" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "taskId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "fromColumnId" varchar(21),
                "toColumnId" varchar(21) NOT NULL,
                "movedByUserId" varchar,
                "moveType" varchar NOT NULL DEFAULT 'advance',
                "notes" text,
                CONSTRAINT "fk_column_log_task_id" FOREIGN KEY ("taskId") REFERENCES "crew_project_task"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_column_log_project_id" FOREIGN KEY ("projectId") REFERENCES "crew_project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_column_log_task" ON "task_column_log" ("taskId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_column_log_project_created" ON "task_column_log" ("projectId", "created")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_column_log_project_created"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_column_log_task"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "task_column_log"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_project_task_column"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_project_task_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "crew_project_task"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_board_column_project_name"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_board_column_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "project_board_column"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_crew_project_crew_name"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_crew_project_crew_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "crew_project"`)
    }
}
