import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * SQLite counterpart of RepairMemoryValidFromFromOccurredAt3620000000000 —
 * see that file for why this exists.
 *
 * Short version: `occurredAt` used to be written only into the `metadata` blob
 * and never onto `validFrom` (the column behavior mining actually reads), so
 * backfilled history was stamped with the ingest time. The real event time is
 * still in `metadata.occurredAt`, so repair in place.
 */
export class RepairMemoryValidFromFromOccurredAtSqlite3620000000000 implements MigrationInterface {
    name = 'RepairMemoryValidFromFromOccurredAtSqlite3620000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // metadata is stored as JSON text here, so json_extract does the work.
        // json_valid() guards rows whose metadata isn't parseable JSON, and the
        // LIKE narrows to something that at least looks like an ISO timestamp —
        // SQLite would otherwise happily store any string in a datetime column.
        await queryRunner.query(`
      UPDATE "clawdbot_memory_item"
      SET "validFrom" = json_extract("metadata", '$.occurredAt')
      WHERE "metadata" IS NOT NULL
        AND json_valid("metadata")
        AND json_extract("metadata", '$.occurredAt') IS NOT NULL
        AND json_type("metadata", '$.occurredAt') = 'text'
        AND json_extract("metadata", '$.occurredAt') LIKE '____-__-__%'
        AND (
          "validFrom" IS NULL
          OR "validFrom" <> json_extract("metadata", '$.occurredAt')
        )
    `)
    }

    public async down(): Promise<void> {
        // Not reversible — the old value was the ingest timestamp, which is the
        // wrong data this migration exists to overwrite. `created` still carries
        // the ingest time.
    }
}
