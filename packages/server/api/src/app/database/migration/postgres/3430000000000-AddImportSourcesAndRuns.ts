import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds the "Sources / Imports" tables:
 *   - `import_source` — per-project pull configuration. Points at a
 *     piece action (e.g. shopify.get_customers) + AppConnection, plus
 *     a schedule and optional per-tenant mapping overrides.
 *   - `import_run`   — execution history. One row per attempt, with
 *     row-level counters and a small JSONB error sample for the UI.
 *     The full stream goes to the application log; this is just the
 *     summary the user sees on the source detail page.
 *
 * Mappings themselves (pieceName + entity → field rules) live as JSON
 * files in packages/server/api/src/app/imports/mappings — the DB only
 * stores per-tenant overrides on `import_source.mappingOverrides`.
 */
export class AddImportSourcesAndRuns3430000000000 implements MigrationInterface {
    name = 'AddImportSourcesAndRuns3430000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "import_source" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "name" character varying(200) NOT NULL,
                "pieceName" character varying(128) NOT NULL,
                "pieceVersion" character varying(32) NOT NULL,
                "actionName" character varying(128) NOT NULL,
                "targetEntity" character varying(32) NOT NULL,
                "connectionId" character varying(21),
                "inputDefaults" jsonb,
                "responseItemsPath" character varying(256),
                "mappingOverrides" jsonb,
                "schedule" character varying(16) NOT NULL DEFAULT 'manual',
                "enabled" boolean NOT NULL DEFAULT true,
                "lastRunAt" timestamp with time zone,
                "lastRunStatus" character varying(32),
                "lastRunError" text,
                "nextRunAt" timestamp with time zone,
                "createdByUserId" character varying(21),
                CONSTRAINT "PK_import_source" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_import_source_project"
            ON "import_source" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_import_source_next_run"
            ON "import_source" ("enabled", "nextRunAt")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_import_source_project_entity"
            ON "import_source" ("projectId", "targetEntity")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_import_source_connection"
            ON "import_source" ("connectionId")
        `)

        await queryRunner.query(`
            CREATE TABLE "import_run" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "sourceId" character varying(21),
                "targetEntity" character varying(32) NOT NULL,
                "status" character varying(32) NOT NULL DEFAULT 'queued',
                "triggeredBy" character varying(32) NOT NULL DEFAULT 'manual',
                "triggeredByUserId" character varying(21),
                "startedAt" timestamp with time zone,
                "finishedAt" timestamp with time zone,
                "rowsRead" integer NOT NULL DEFAULT 0,
                "rowsCreated" integer NOT NULL DEFAULT 0,
                "rowsUpdated" integer NOT NULL DEFAULT 0,
                "rowsFailed" integer NOT NULL DEFAULT 0,
                "errorSummary" text,
                "errorsSample" jsonb,
                CONSTRAINT "PK_import_run" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_import_run_project_created"
            ON "import_run" ("projectId", "created")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_import_run_source_created"
            ON "import_run" ("sourceId", "created")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_import_run_project_status"
            ON "import_run" ("projectId", "status")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_import_run_project_status"`)
        await queryRunner.query(`DROP INDEX "idx_import_run_source_created"`)
        await queryRunner.query(`DROP INDEX "idx_import_run_project_created"`)
        await queryRunner.query(`DROP TABLE "import_run"`)
        await queryRunner.query(`DROP INDEX "idx_import_source_connection"`)
        await queryRunner.query(`DROP INDEX "idx_import_source_project_entity"`)
        await queryRunner.query(`DROP INDEX "idx_import_source_next_run"`)
        await queryRunner.query(`DROP INDEX "idx_import_source_project"`)
        await queryRunner.query(`DROP TABLE "import_source"`)
    }
}
