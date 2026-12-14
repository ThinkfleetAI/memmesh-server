import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOrgChartSqlite1985000000000 implements MigrationInterface {
    name = 'AddOrgChartSqlite1985000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "org_position" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "title" varchar NOT NULL,
                "role" varchar(128) NOT NULL,
                "department" varchar,
                "color" varchar(7),
                "status" varchar(16) NOT NULL DEFAULT 'active',
                "reportsToId" varchar(21),
                "personaId" varchar(21),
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
                CONSTRAINT "fk_org_position_reports_to" FOREIGN KEY ("reportsToId") REFERENCES "org_position"("id") ON DELETE SET NULL,
                CONSTRAINT "fk_org_position_persona" FOREIGN KEY ("personaId") REFERENCES "persona"("id") ON DELETE SET NULL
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
            CREATE TABLE "goal" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "title" varchar NOT NULL,
                "description" text,
                "level" varchar(16) NOT NULL DEFAULT 'task',
                "status" varchar(16) NOT NULL DEFAULT 'planned',
                "parentId" varchar(21),
                "ownerPositionId" varchar(21),
                "targetDate" varchar,
                CONSTRAINT "fk_goal_parent" FOREIGN KEY ("parentId") REFERENCES "goal"("id") ON DELETE SET NULL,
                CONSTRAINT "fk_goal_owner_position" FOREIGN KEY ("ownerPositionId") REFERENCES "org_position"("id") ON DELETE SET NULL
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
            CREATE TABLE "connected_agent" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "positionId" varchar(21),
                "name" varchar NOT NULL,
                "agentTool" varchar(32) NOT NULL,
                "connectionType" varchar(32) NOT NULL,
                "status" varchar(16) NOT NULL DEFAULT 'offline',
                "lastHeartbeatAt" datetime,
                "capabilities" text NOT NULL DEFAULT '[]',
                "metadata" text,
                "token" varchar NOT NULL,
                CONSTRAINT "fk_connected_agent_position" FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_connected_agent_project" ON "connected_agent" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_connected_agent_position" ON "connected_agent" ("positionId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "idx_connected_agent_token" ON "connected_agent" ("token")`)
        await queryRunner.query(`CREATE INDEX "idx_connected_agent_status" ON "connected_agent" ("projectId", "status")`)

        // ── Org Project Board Tables ─────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE "org_project" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "positionId" varchar(21) NOT NULL,
                "goalId" varchar(21),
                "name" varchar NOT NULL,
                "description" text,
                "status" varchar(16) NOT NULL DEFAULT 'active',
                "color" varchar(7),
                CONSTRAINT "fk_org_project_position" FOREIGN KEY ("positionId") REFERENCES "org_position"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_org_project_goal" FOREIGN KEY ("goalId") REFERENCES "goal"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_org_project_project_id" ON "org_project" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_org_project_position_id" ON "org_project" ("positionId")`)
        await queryRunner.query(`CREATE INDEX "idx_org_project_goal_id" ON "org_project" ("goalId")`)

        await queryRunner.query(`
            CREATE TABLE "org_project_column" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "orgProjectId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "color" varchar(7),
                "position" integer NOT NULL DEFAULT 0,
                CONSTRAINT "fk_org_project_column_project" FOREIGN KEY ("orgProjectId") REFERENCES "org_project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_org_project_column_project" ON "org_project_column" ("orgProjectId")`)

        await queryRunner.query(`
            CREATE TABLE "org_project_task" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "orgProjectId" varchar(21) NOT NULL,
                "columnId" varchar(21) NOT NULL,
                "assigneePositionId" varchar(21),
                "title" varchar NOT NULL,
                "description" text,
                "priority" varchar(16) NOT NULL DEFAULT 'medium',
                "position" integer NOT NULL DEFAULT 0,
                "labels" text NOT NULL DEFAULT '[]',
                "externalSource" varchar(32),
                "externalId" varchar,
                "externalUrl" text,
                "lastSyncedAt" datetime,
                "dueDate" varchar,
                "tokenUsageCents" integer NOT NULL DEFAULT 0,
                CONSTRAINT "fk_org_project_task_project" FOREIGN KEY ("orgProjectId") REFERENCES "org_project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_org_project_task_column" FOREIGN KEY ("columnId") REFERENCES "org_project_column"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_org_project_task_assignee" FOREIGN KEY ("assigneePositionId") REFERENCES "org_position"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_org_project_task_project" ON "org_project_task" ("orgProjectId")`)
        await queryRunner.query(`CREATE INDEX "idx_org_project_task_column" ON "org_project_task" ("columnId")`)
        await queryRunner.query(`CREATE INDEX "idx_org_project_task_assignee" ON "org_project_task" ("assigneePositionId")`)
        await queryRunner.query(`CREATE INDEX "idx_org_project_task_external" ON "org_project_task" ("externalSource", "externalId")`)

        await queryRunner.query(`
            CREATE TABLE "org_project_integration" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "orgProjectId" varchar(21) NOT NULL,
                "provider" varchar(32) NOT NULL,
                "name" varchar NOT NULL,
                "config" text,
                "syncDirection" varchar(16) NOT NULL DEFAULT 'bidirectional',
                "enabled" integer NOT NULL DEFAULT 1,
                "lastSyncedAt" datetime,
                "connectionId" varchar(21),
                CONSTRAINT "fk_org_project_integration_project" FOREIGN KEY ("orgProjectId") REFERENCES "org_project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_org_project_integration_project" ON "org_project_integration" ("orgProjectId")`)

        await queryRunner.query(`
            CREATE TABLE "org_project_repository" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "orgProjectId" varchar(21) NOT NULL,
                "provider" varchar(32) NOT NULL,
                "name" varchar NOT NULL,
                "repoUrl" text NOT NULL,
                "defaultBranch" varchar NOT NULL DEFAULT 'main',
                "connectionId" varchar(21),
                CONSTRAINT "fk_org_project_repository_project" FOREIGN KEY ("orgProjectId") REFERENCES "org_project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_org_project_repository_project" ON "org_project_repository" ("orgProjectId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_org_project_repository_project"`)
        await queryRunner.query(`DROP TABLE "org_project_repository"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_integration_project"`)
        await queryRunner.query(`DROP TABLE "org_project_integration"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_task_external"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_task_assignee"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_task_column"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_task_project"`)
        await queryRunner.query(`DROP TABLE "org_project_task"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_column_project"`)
        await queryRunner.query(`DROP TABLE "org_project_column"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_goal_id"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_position_id"`)
        await queryRunner.query(`DROP INDEX "idx_org_project_project_id"`)
        await queryRunner.query(`DROP TABLE "org_project"`)
        await queryRunner.query(`DROP INDEX "idx_connected_agent_status"`)
        await queryRunner.query(`DROP INDEX "idx_connected_agent_token"`)
        await queryRunner.query(`DROP INDEX "idx_connected_agent_position"`)
        await queryRunner.query(`DROP INDEX "idx_connected_agent_project"`)
        await queryRunner.query(`DROP TABLE "connected_agent"`)
        await queryRunner.query(`DROP INDEX "idx_goal_owner_position"`)
        await queryRunner.query(`DROP INDEX "idx_goal_parent"`)
        await queryRunner.query(`DROP INDEX "idx_goal_project_id"`)
        await queryRunner.query(`DROP TABLE "goal"`)
        await queryRunner.query(`DROP INDEX "idx_org_position_persona"`)
        await queryRunner.query(`DROP INDEX "idx_org_position_reports_to"`)
        await queryRunner.query(`DROP INDEX "idx_org_position_project_id"`)
        await queryRunner.query(`DROP TABLE "org_position"`)
    }
}
