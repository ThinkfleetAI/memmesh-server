import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Self-serve bulk memory export.
 *
 * `memory_export` tracks an asynchronous export job: the user kicks one off,
 * the MEMORY_EXPORT_RUN system job pages the project's `clawdbot_memory_item`
 * rows, serializes them (JSON/JSONL/CSV), gzips the result into the `file`
 * table (FileType.MEMORY_EXPORT), and writes the artifact ref + counts back
 * here. The Exports UI polls this table for status and links to the download.
 *
 * Engine-independent by design: memory items live in this SaaS Postgres, so
 * the export reads them directly — no gRPC round-trip per row.
 */
export class AddMemoryExport4350000000000 implements MigrationInterface {
    name = 'AddMemoryExport4350000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_export" (
                "id"                  varchar(21)  PRIMARY KEY,
                "created"             timestamp with time zone NOT NULL DEFAULT now(),
                "updated"            timestamp with time zone NOT NULL DEFAULT now(),
                "platformId"          varchar(21)  NOT NULL,
                "projectId"           varchar(21)  NOT NULL,
                "status"              varchar(16)  NOT NULL DEFAULT 'queued',
                "format"              varchar(8)   NOT NULL DEFAULT 'json',
                "filters"             jsonb        NULL,
                "fileId"              varchar(21)  NULL,
                "memoryCount"         integer      NULL,
                "sizeBytes"           integer      NULL,
                "error"               text         NULL,
                "requestedByUserId"   varchar(21)  NULL,
                "completed"           timestamp with time zone NULL
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_export_project_created"
              ON "memory_export" ("projectId", "created" DESC)
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_export_platform_created"
              ON "memory_export" ("platformId", "created" DESC)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_export_platform_created"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_export_project_created"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_export"`)
    }
}
