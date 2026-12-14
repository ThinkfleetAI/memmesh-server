import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddProjectIntegrationsAndRepositories1780000000000 implements MigrationInterface {
    name = 'AddProjectIntegrationsAndRepositories1780000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // crew_project_integration table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "crew_project_integration" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "crewProjectId" varchar(21) NOT NULL,
                "integrationType" varchar NOT NULL,
                "connectionId" varchar(21),
                "config" jsonb NOT NULL,
                "syncDirection" varchar NOT NULL DEFAULT 'import_only',
                "enabled" boolean NOT NULL DEFAULT true,
                "lastSyncAt" TIMESTAMP WITH TIME ZONE,
                "lastSyncStatus" varchar,
                "lastSyncError" text,
                CONSTRAINT "fk_integration_project_id" FOREIGN KEY ("crewProjectId") REFERENCES "crew_project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_integration_connection_id" FOREIGN KEY ("connectionId") REFERENCES "app_connection"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_integration_project" ON "crew_project_integration" ("crewProjectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_integration_project_type" ON "crew_project_integration" ("crewProjectId", "integrationType")`)

        // crew_project_repository table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "crew_project_repository" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "crewProjectId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "provider" varchar NOT NULL,
                "repoUrl" varchar NOT NULL,
                "defaultBranch" varchar NOT NULL DEFAULT 'main',
                "connectionId" varchar(21),
                CONSTRAINT "fk_repository_project_id" FOREIGN KEY ("crewProjectId") REFERENCES "crew_project"("id") ON DELETE CASCADE,
                CONSTRAINT "fk_repository_connection_id" FOREIGN KEY ("connectionId") REFERENCES "app_connection"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_repository_project" ON "crew_project_repository" ("crewProjectId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_repository_project_url" ON "crew_project_repository" ("crewProjectId", "repoUrl")`)

        // Add external tracking columns to crew_project_task
        await queryRunner.query(`ALTER TABLE "crew_project_task" ADD COLUMN IF NOT EXISTS "externalSource" varchar`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" ADD COLUMN IF NOT EXISTS "externalId" varchar`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" ADD COLUMN IF NOT EXISTS "externalUrl" varchar`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" ADD COLUMN IF NOT EXISTS "lastSyncedAt" TIMESTAMP WITH TIME ZONE`)

        // Partial unique index for de-duplication of external items
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_task_external"
            ON "crew_project_task" ("projectId", "externalSource", "externalId")
            WHERE "externalSource" IS NOT NULL AND "externalId" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_task_external"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "lastSyncedAt"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "externalUrl"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "externalId"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "externalSource"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_repository_project_url"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_repository_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "crew_project_repository"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_integration_project_type"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_integration_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "crew_project_integration"`)
    }
}
