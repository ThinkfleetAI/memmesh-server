import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Idempotent knowledge-graph extraction tracking.
 *
 * Before: the housekeeping backfill picked memories where no
 * memory_edge yet existed for the source memory. That worked for
 * "haven't extracted yet" but fell over in two cases:
 *
 *   1. Extraction ran and produced zero entities/edges (e.g. content
 *      didn't match any extractor patterns). Next sweep picked the
 *      same memory up again, re-paid the LLM cost, got the same zero
 *      result. Unbounded waste.
 *
 *   2. A memory was edited after first extraction. The old edges
 *      still existed, so the sweep skipped re-running — the graph
 *      drifted from the current text.
 *
 * Track the content hash + extraction timestamp explicitly. Backfill
 * predicate becomes:
 *
 *   extractionContentHash IS NULL                  -- never extracted
 *   OR extractionContentHash != md5(content)       -- content edited since
 *
 * md5 over sha256 here because Postgres md5() is built-in (no pgcrypto
 * dependency) and we're using it for change-detection, not auth.
 */
export class AddMemoryExtractionTracking3520000000000 implements MigrationInterface {
    name = 'AddMemoryExtractionTracking3520000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
              ADD COLUMN IF NOT EXISTS "extractionContentHash" varchar(64) NULL,
              ADD COLUMN IF NOT EXISTS "lastExtractionAt" timestamp with time zone NULL
        `)
        // Partial index: only rows that need re-checking. Rows whose
        // hash matches current content don't need scanning at all.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_extraction_pending"
              ON "clawdbot_memory_item" ("platformId", "projectId")
              WHERE "extractionContentHash" IS NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_extraction_pending"`)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
              DROP COLUMN IF EXISTS "lastExtractionAt",
              DROP COLUMN IF EXISTS "extractionContentHash"
        `)
    }
}
