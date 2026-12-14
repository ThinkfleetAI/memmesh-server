import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 3i — proactive event system.
 *
 * `memory_event` is the engine's outbound notification log. Every
 * interesting state change (a pattern emerging, a risk firing, a
 * segment shifting, consent changing) writes one row here. Subscribers
 * (Phase 3j alert rules, webhook destinations, polling clients) read
 * from it.
 *
 * Idempotency: `dedupe_key` is a per-project hash. Re-emitting the
 * same logical event within the dedupe window is silently dropped
 * via INSERT ... ON CONFLICT DO NOTHING. Keeps the log clean when
 * mining sweeps re-detect a pattern that's already known.
 *
 * Retention: caller-side. v1 ships with no TTL; Phase 3i-bis adds a
 * scheduled prune of rows older than 30 days.
 */
export class AddMemoryEvent3450000000000 implements MigrationInterface {
    name = 'AddMemoryEvent3450000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_event" (
                "id"                   varchar(21)   PRIMARY KEY,
                "created"              timestamp with time zone NOT NULL DEFAULT now(),
                "updated"              timestamp with time zone NOT NULL DEFAULT now(),
                "platformId"           varchar(21)   NOT NULL,
                "projectId"            varchar(21)   NOT NULL,
                "eventType"            text          NOT NULL,
                "subjectKind"          text          NULL,
                "subjectExternalId"    text          NULL,
                "severity"             text          NOT NULL DEFAULT 'info',
                "payload"              jsonb         NOT NULL DEFAULT '{}'::jsonb,
                "sourceMemoryIds"      text[]        NOT NULL DEFAULT ARRAY[]::text[],
                "sourcePatternId"      varchar(21)   NULL,
                "emittedByPack"        text          NULL,
                "deliveredTo"          jsonb         NOT NULL DEFAULT '[]'::jsonb,
                "dedupeKey"            text          NOT NULL,
                "occurredAt"           timestamp with time zone NOT NULL DEFAULT now()
            )
        `)

        // Dedupe key — same project + same dedupe key in a short window
        // is a re-emission. Partial-unique only on the dedupe_key per
        // project ensures cross-project events don't collide.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_memory_event_dedupe"
              ON "memory_event" ("projectId", "dedupeKey")
        `)

        // Subscriber polling: "events for my project newer than X".
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_event_project_time"
              ON "memory_event" ("projectId", "occurredAt" DESC)
        `)

        // Subject-scoped reads (for the eventual /subjects/:id/events view).
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_event_subject"
              ON "memory_event" ("projectId", "subjectKind", "subjectExternalId", "occurredAt" DESC)
              WHERE "subjectKind" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_event_subject"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_event_project_time"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_memory_event_dedupe"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_event"`)
    }
}
