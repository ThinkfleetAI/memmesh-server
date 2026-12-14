import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOrgChartExtendedFields1985000000001 implements MigrationInterface {
    name = 'AddOrgChartExtendedFields1985000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add new columns to org_position (may already exist if migration was fresh)
        const table = await queryRunner.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'org_position'`)
        const existingColumns = new Set(table.map((r: { column_name: string }) => r.column_name))

        if (!existingColumns.has('assigneeType')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "assigneeType" character varying(16) NOT NULL DEFAULT 'agent'`)
        }
        if (!existingColumns.has('userId')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "userId" character varying(21)`)
        }
        if (!existingColumns.has('color')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "color" character varying(7)`)
        }
        if (!existingColumns.has('systemPrompt')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "systemPrompt" text`)
        }
        if (!existingColumns.has('rules')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "rules" text`)
        }
        if (!existingColumns.has('expectedOutcomes')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "expectedOutcomes" text`)
        }
        if (!existingColumns.has('toolIds')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "toolIds" text NOT NULL DEFAULT '[]'`)
        }
        if (!existingColumns.has('runtimeConfig')) {
            await queryRunner.query(`ALTER TABLE "org_position" ADD "runtimeConfig" text`)
        }

        // Create connected_agent table if not exists
        const caExists = await queryRunner.query(`SELECT to_regclass('public.connected_agent') as exists`)
        if (!caExists[0]?.exists) {
            await queryRunner.query(`
                CREATE TABLE "connected_agent" (
                    "id" character varying(21) NOT NULL,
                    "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "projectId" character varying(21) NOT NULL,
                    "positionId" character varying(21),
                    "name" character varying NOT NULL,
                    "agentTool" character varying(32) NOT NULL,
                    "connectionType" character varying(32) NOT NULL,
                    "status" character varying(16) NOT NULL DEFAULT 'offline',
                    "lastHeartbeatAt" TIMESTAMP WITH TIME ZONE,
                    "capabilities" text NOT NULL DEFAULT '[]',
                    "metadata" text,
                    "token" character varying NOT NULL,
                    CONSTRAINT "PK_connected_agent" PRIMARY KEY ("id")
                )
            `)
            await queryRunner.query(`CREATE INDEX "idx_connected_agent_project" ON "connected_agent" ("projectId")`)
            await queryRunner.query(`CREATE INDEX "idx_connected_agent_position" ON "connected_agent" ("positionId")`)
            await queryRunner.query(`CREATE UNIQUE INDEX "idx_connected_agent_token" ON "connected_agent" ("token")`)
            await queryRunner.query(`CREATE INDEX "idx_connected_agent_status" ON "connected_agent" ("projectId", "status")`)
            await queryRunner.query(`ALTER TABLE "connected_agent" ADD CONSTRAINT "fk_connected_agent_position" FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE SET NULL`)
        }

        // Create org_project tables if not exist
        const opExists = await queryRunner.query(`SELECT to_regclass('public.org_project') as exists`)
        if (!opExists[0]?.exists) {
            await queryRunner.query(`
                CREATE TABLE "org_project" (
                    "id" character varying(21) NOT NULL,
                    "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "projectId" character varying(21) NOT NULL,
                    "positionId" character varying(21) NOT NULL,
                    "goalId" character varying(21),
                    "name" character varying NOT NULL,
                    "description" text,
                    "status" character varying(16) NOT NULL DEFAULT 'active',
                    "color" character varying(7),
                    CONSTRAINT "PK_org_project" PRIMARY KEY ("id")
                )
            `)
            await queryRunner.query(`CREATE INDEX "idx_org_project_project_id" ON "org_project" ("projectId")`)
            await queryRunner.query(`CREATE INDEX "idx_org_project_position_id" ON "org_project" ("positionId")`)
            await queryRunner.query(`CREATE INDEX "idx_org_project_goal_id" ON "org_project" ("goalId")`)
            await queryRunner.query(`ALTER TABLE "org_project" ADD CONSTRAINT "fk_org_project_position" FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE CASCADE`)
            await queryRunner.query(`ALTER TABLE "org_project" ADD CONSTRAINT "fk_org_project_goal" FOREIGN KEY ("goalId") REFERENCES "goal"("id") ON DELETE SET NULL`)

            await queryRunner.query(`
                CREATE TABLE "org_project_column" (
                    "id" character varying(21) NOT NULL,
                    "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "orgProjectId" character varying(21) NOT NULL,
                    "name" character varying NOT NULL,
                    "color" character varying(7),
                    "position" integer NOT NULL DEFAULT 0,
                    CONSTRAINT "PK_org_project_column" PRIMARY KEY ("id")
                )
            `)
            await queryRunner.query(`CREATE INDEX "idx_org_project_column_project" ON "org_project_column" ("orgProjectId")`)
            await queryRunner.query(`ALTER TABLE "org_project_column" ADD CONSTRAINT "fk_org_project_column_project" FOREIGN KEY ("orgProjectId") REFERENCES "org_project"("id") ON DELETE CASCADE`)

            await queryRunner.query(`
                CREATE TABLE "org_project_task" (
                    "id" character varying(21) NOT NULL,
                    "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "orgProjectId" character varying(21) NOT NULL,
                    "columnId" character varying(21) NOT NULL,
                    "assigneePositionId" character varying(21),
                    "title" character varying NOT NULL,
                    "description" text,
                    "priority" character varying(16) NOT NULL DEFAULT 'medium',
                    "position" integer NOT NULL DEFAULT 0,
                    "labels" text NOT NULL DEFAULT '[]',
                    "externalSource" character varying(32),
                    "externalId" character varying,
                    "externalUrl" text,
                    "lastSyncedAt" TIMESTAMP WITH TIME ZONE,
                    "dueDate" character varying,
                    "tokenUsageCents" integer NOT NULL DEFAULT 0,
                    CONSTRAINT "PK_org_project_task" PRIMARY KEY ("id")
                )
            `)
            await queryRunner.query(`CREATE INDEX "idx_org_project_task_project" ON "org_project_task" ("orgProjectId")`)
            await queryRunner.query(`CREATE INDEX "idx_org_project_task_column" ON "org_project_task" ("columnId")`)
            await queryRunner.query(`CREATE INDEX "idx_org_project_task_assignee" ON "org_project_task" ("assigneePositionId")`)
            await queryRunner.query(`CREATE INDEX "idx_org_project_task_external" ON "org_project_task" ("externalSource", "externalId")`)
            await queryRunner.query(`ALTER TABLE "org_project_task" ADD CONSTRAINT "fk_org_project_task_project" FOREIGN KEY ("orgProjectId") REFERENCES "org_project"("id") ON DELETE CASCADE`)
            await queryRunner.query(`ALTER TABLE "org_project_task" ADD CONSTRAINT "fk_org_project_task_column" FOREIGN KEY ("columnId") REFERENCES "org_project_column"("id") ON DELETE CASCADE`)
            await queryRunner.query(`ALTER TABLE "org_project_task" ADD CONSTRAINT "fk_org_project_task_assignee" FOREIGN KEY ("assigneePositionId") REFERENCES "org_position"("id") ON DELETE SET NULL`)

            await queryRunner.query(`
                CREATE TABLE "org_project_integration" (
                    "id" character varying(21) NOT NULL,
                    "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "orgProjectId" character varying(21) NOT NULL,
                    "provider" character varying(32) NOT NULL,
                    "name" character varying NOT NULL,
                    "config" text,
                    "syncDirection" character varying(16) NOT NULL DEFAULT 'bidirectional',
                    "enabled" boolean NOT NULL DEFAULT true,
                    "lastSyncedAt" TIMESTAMP WITH TIME ZONE,
                    "connectionId" character varying(21),
                    CONSTRAINT "PK_org_project_integration" PRIMARY KEY ("id")
                )
            `)
            await queryRunner.query(`CREATE INDEX "idx_org_project_integration_project" ON "org_project_integration" ("orgProjectId")`)
            await queryRunner.query(`ALTER TABLE "org_project_integration" ADD CONSTRAINT "fk_org_project_integration_project" FOREIGN KEY ("orgProjectId") REFERENCES "org_project"("id") ON DELETE CASCADE`)

            await queryRunner.query(`
                CREATE TABLE "org_project_repository" (
                    "id" character varying(21) NOT NULL,
                    "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                    "orgProjectId" character varying(21) NOT NULL,
                    "provider" character varying(32) NOT NULL,
                    "name" character varying NOT NULL,
                    "repoUrl" text NOT NULL,
                    "defaultBranch" character varying NOT NULL DEFAULT 'main',
                    "connectionId" character varying(21),
                    CONSTRAINT "PK_org_project_repository" PRIMARY KEY ("id")
                )
            `)
            await queryRunner.query(`CREATE INDEX "idx_org_project_repository_project" ON "org_project_repository" ("orgProjectId")`)
            await queryRunner.query(`ALTER TABLE "org_project_repository" ADD CONSTRAINT "fk_org_project_repository_project" FOREIGN KEY ("orgProjectId") REFERENCES "org_project"("id") ON DELETE CASCADE`)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Only drop columns that this migration added (not the full tables)
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "runtimeConfig"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "toolIds"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "expectedOutcomes"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "rules"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "systemPrompt"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "color"`)
    }
}
