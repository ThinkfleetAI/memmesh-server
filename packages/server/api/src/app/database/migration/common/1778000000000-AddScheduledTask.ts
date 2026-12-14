import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddScheduledTask1778000000000 implements MigrationInterface {
    name = 'AddScheduledTask1778000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "scheduled_task" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "chatbotId" varchar(21),
                "personaId" varchar(21),
                "name" varchar NOT NULL,
                "description" text,
                "taskPrompt" text NOT NULL,
                "cronExpression" varchar(100) NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "lastRunAt" TIMESTAMP WITH TIME ZONE,
                "nextRunAt" TIMESTAMP WITH TIME ZONE,
                "createdById" varchar(21),
                CONSTRAINT "fk_scheduled_task_project" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_scheduled_task_project_id" ON "scheduled_task" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_scheduled_task_enabled" ON "scheduled_task" ("enabled")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "scheduled_task"`)
    }
}
