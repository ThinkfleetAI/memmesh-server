import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Memory READ audit log. The Shield/governance pitch hinges on
 * answering "who accessed what and when" — write-side supersession
 * already records changes, but reads were invisible.
 *
 * Append-only. Never updated, never (manually) deleted. The retention
 * policy is a TIER 3 concern — for now, rows accumulate.
 *
 * Event types:
 *   - search       — semantic recall via search() / memory_recall
 *   - list         — paginated listing via list()
 *   - prompt       — getTopMemoriesForPrompt() (system prompt assembly)
 *   - block_get    — single block read
 *   - block_list   — bulk block listing
 *
 * `actor` is intentionally a string (not a FK) so callers can record
 * "mcp-caller", "sleep-consolidator", or arbitrary subsystem names
 * without forcing them into the user/agent table model.
 */
export class AddMemoryAuditEvent3120000000000 implements MigrationInterface {
    name = 'AddMemoryAuditEvent3120000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_audit_event" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21),
                "actor" varchar(128) NOT NULL,
                "eventType" varchar(32) NOT NULL,
                "query" text,
                "scope" varchar,
                "memoryIds" text,
                "resultCount" integer NOT NULL DEFAULT 0,
                "metadata" jsonb
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_audit_platform_created"
            ON "memory_audit_event" ("platformId", "created" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_audit_project_created"
            ON "memory_audit_event" ("projectId", "created" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_audit_actor"
            ON "memory_audit_event" ("platformId", "actor", "created" DESC)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_audit_event_type"
            ON "memory_audit_event" ("platformId", "eventType", "created" DESC)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_audit_event_type"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_audit_actor"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_audit_project_created"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_audit_platform_created"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_audit_event"`)
    }
}
