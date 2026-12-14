import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentRunner1960000000000 implements MigrationInterface {
    name = 'AddAgentRunner1960000000000'

    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_runner" (
                "id" varchar(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "platformId" varchar(21) NOT NULL,
                "userId" varchar(21) NOT NULL,
                "name" varchar(256) NOT NULL,
                "status" varchar(32) NOT NULL DEFAULT 'offline',
                "machineId" varchar(256) NOT NULL,
                "os" varchar(64) NOT NULL,
                "version" varchar(32) NOT NULL,
                "capabilities" jsonb NOT NULL DEFAULT '[]',
                "maxConcurrentTasks" integer NOT NULL DEFAULT 3,
                "activeTaskCount" integer NOT NULL DEFAULT 0,
                "lastHeartbeatAt" timestamp with time zone,
                "licenseKey" varchar,
                CONSTRAINT "pk_agent_runner" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_runner_project_id" ON "agent_runner" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_runner_user_id" ON "agent_runner" ("userId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_agent_runner_machine_id" ON "agent_runner" ("machineId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_runner_status" ON "agent_runner" ("status")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "runner_task" (
                "id" varchar(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "platformId" varchar(21) NOT NULL,
                "runnerId" varchar(21),
                "personaId" varchar(21),
                "sessionId" varchar,
                "userId" varchar(21) NOT NULL,
                "type" varchar(32) NOT NULL DEFAULT 'generic',
                "status" varchar(32) NOT NULL DEFAULT 'queued',
                "title" varchar(512) NOT NULL,
                "prompt" text NOT NULL,
                "context" jsonb,
                "result" text,
                "errorMessage" text,
                "startedAt" timestamp with time zone,
                "completedAt" timestamp with time zone,
                "inputTokens" integer DEFAULT 0,
                "outputTokens" integer DEFAULT 0,
                CONSTRAINT "pk_runner_task" PRIMARY KEY ("id"),
                CONSTRAINT "fk_runner_task_runner" FOREIGN KEY ("runnerId")
                    REFERENCES "agent_runner"("id") ON DELETE SET NULL
            )
        `)

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_runner_task_project_id" ON "runner_task" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_runner_task_runner_id" ON "runner_task" ("runnerId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_runner_task_status" ON "runner_task" ("status")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_runner_task_user_id" ON "runner_task" ("userId")`)
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "runner_task"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_runner"`)
    }
}
