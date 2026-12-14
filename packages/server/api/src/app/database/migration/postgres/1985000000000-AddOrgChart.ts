import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOrgChart1985000000000 implements MigrationInterface {
    name = 'AddOrgChart1985000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "org_position" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "title" character varying NOT NULL,
                "role" character varying(128) NOT NULL,
                "department" character varying,
                "color" character varying(7),
                "status" character varying(16) NOT NULL DEFAULT 'active',
                "reportsToId" character varying(21),
                "personaId" character varying(21),
                "capabilities" text,
                "systemPrompt" text,
                "rules" text,
                "expectedOutcomes" text,
                "toolIds" text NOT NULL DEFAULT '[]',
                "runtimeConfig" text,
                "budgetMonthlyCents" integer NOT NULL DEFAULT 0,
                "spentMonthlyCents" integer NOT NULL DEFAULT 0,
                "heartbeatIntervalSec" integer,
                "positionX" float NOT NULL DEFAULT 0,
                "positionY" float NOT NULL DEFAULT 0,
                CONSTRAINT "PK_org_position" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_org_position_project_id" ON "org_position" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_org_position_reports_to" ON "org_position" ("projectId", "reportsToId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_org_position_persona" ON "org_position" ("personaId")
        `)
        await queryRunner.query(`
            ALTER TABLE "org_position"
            ADD CONSTRAINT "fk_org_position_reports_to"
            FOREIGN KEY ("reportsToId") REFERENCES "org_position"("id") ON DELETE SET NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "org_position"
            ADD CONSTRAINT "fk_org_position_persona"
            FOREIGN KEY ("personaId") REFERENCES "persona"("id") ON DELETE SET NULL
        `)

        await queryRunner.query(`
            CREATE TABLE "goal" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "title" character varying NOT NULL,
                "description" text,
                "level" character varying(16) NOT NULL DEFAULT 'task',
                "status" character varying(16) NOT NULL DEFAULT 'planned',
                "parentId" character varying(21),
                "ownerPositionId" character varying(21),
                "targetDate" character varying,
                CONSTRAINT "PK_goal" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_goal_project_id" ON "goal" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_goal_parent" ON "goal" ("projectId", "parentId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_goal_owner_position" ON "goal" ("ownerPositionId")
        `)
        await queryRunner.query(`
            ALTER TABLE "goal"
            ADD CONSTRAINT "fk_goal_parent"
            FOREIGN KEY ("parentId") REFERENCES "goal"("id") ON DELETE SET NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "goal"
            ADD CONSTRAINT "fk_goal_owner_position"
            FOREIGN KEY ("ownerPositionId") REFERENCES "org_position"("id") ON DELETE SET NULL
        `)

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
        await queryRunner.query(`
            CREATE INDEX "idx_connected_agent_project" ON "connected_agent" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_connected_agent_position" ON "connected_agent" ("positionId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_connected_agent_token" ON "connected_agent" ("token")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_connected_agent_status" ON "connected_agent" ("projectId", "status")
        `)
        await queryRunner.query(`
            ALTER TABLE "connected_agent"
            ADD CONSTRAINT "fk_connected_agent_position"
            FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE SET NULL
        `)

        // ── Org Project Board Tables ─────────────────────────────────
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

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Project board tables (reverse order)
        await queryRunner.query(`ALTER TABLE "org_project_repository" DROP CONSTRAINT "fk_org_project_repository_project"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_repository_project"`)
        await queryRunner.query(`DROP TABLE "org_project_repository"`)
        await queryRunner.query(`ALTER TABLE "org_project_integration" DROP CONSTRAINT "fk_org_project_integration_project"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_integration_project"`)
        await queryRunner.query(`DROP TABLE "org_project_integration"`)
        await queryRunner.query(`ALTER TABLE "org_project_task" DROP CONSTRAINT "fk_org_project_task_assignee"`)
        await queryRunner.query(`ALTER TABLE "org_project_task" DROP CONSTRAINT "fk_org_project_task_column"`)
        await queryRunner.query(`ALTER TABLE "org_project_task" DROP CONSTRAINT "fk_org_project_task_project"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_task_external"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_task_assignee"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_task_column"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_task_project"`)
        await queryRunner.query(`DROP TABLE "org_project_task"`)
        await queryRunner.query(`ALTER TABLE "org_project_column" DROP CONSTRAINT "fk_org_project_column_project"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_column_project"`)
        await queryRunner.query(`DROP TABLE "org_project_column"`)
        await queryRunner.query(`ALTER TABLE "org_project" DROP CONSTRAINT "fk_org_project_goal"`)
        await queryRunner.query(`ALTER TABLE "org_project" DROP CONSTRAINT "fk_org_project_position"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_goal_id"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_position_id"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_project_id"`)
        await queryRunner.query(`DROP TABLE "org_project"`)
        // Connected agent
        await queryRunner.query(`ALTER TABLE "connected_agent" DROP CONSTRAINT "fk_connected_agent_position"`)
        await queryRunner.query(`DROP INDEX "idx_connected_agent_status"`)
        await queryRunner.query(`DROP INDEX "idx_connected_agent_token"`)
        await queryRunner.query(`DROP INDEX "idx_connected_agent_position"`)
        await queryRunner.query(`DROP INDEX "idx_connected_agent_project"`)
        await queryRunner.query(`DROP TABLE "connected_agent"`)
        await queryRunner.query(`ALTER TABLE "goal" DROP CONSTRAINT "fk_goal_owner_position"`)
        await queryRunner.query(`ALTER TABLE "goal" DROP CONSTRAINT "fk_goal_parent"`)
        await queryRunner.query(`DROP INDEX "idx_goal_owner_position"`)
        await queryRunner.query(`DROP INDEX "idx_goal_parent"`)
        await queryRunner.query(`DROP INDEX "idx_goal_project_id"`)
        await queryRunner.query(`DROP TABLE "goal"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP CONSTRAINT "fk_org_position_persona"`)
        await queryRunner.query(`ALTER TABLE "org_position" DROP CONSTRAINT "fk_org_position_reports_to"`)
        await queryRunner.query(`DROP INDEX "idx_org_position_persona"`)
        await queryRunner.query(`DROP INDEX "idx_org_position_reports_to"`)
        await queryRunner.query(`DROP INDEX "idx_org_position_project_id"`)
        await queryRunner.query(`DROP TABLE "org_position"`)
    }
}
