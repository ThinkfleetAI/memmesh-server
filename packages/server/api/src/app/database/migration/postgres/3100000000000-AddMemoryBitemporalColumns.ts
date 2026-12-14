import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Bi-temporal columns on `clawdbot_memory_item`. Two distinct time axes:
 *
 *   - `validFrom` / `validTo`: when the fact was/is true in the world.
 *     `validTo IS NULL` means "currently true." Set by supersede() when
 *     a newer memory replaces an old one.
 *
 *   - `learnedAt`: when the agent first recorded the fact. Distinct from
 *     `created` (the row insert time) because a backfilled or imported
 *     fact might have been "learned" earlier than its row was inserted.
 *
 * Together these enable two audit queries that the platform couldn't
 * answer before:
 *
 *   1. "What was true on date X?" — `validFrom <= X AND (validTo IS NULL OR validTo > X)`
 *   2. "What did the agent know on date X?" — `learnedAt <= X`
 *
 * For Shield/enterprise governance, #2 is the load-bearing query: it
 * proves what the agent did or did not know at the time it acted.
 *
 * Backfill: `learnedAt = validFrom = created` for existing rows. They're
 * assumed to have been valid since being learned, with no superseding
 * event recorded — matches the pre-bi-temporal behavior.
 */
export class AddMemoryBitemporalColumns3100000000000 implements MigrationInterface {
    name = 'AddMemoryBitemporalColumns3100000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "validFrom" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "validTo" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "learnedAt" TIMESTAMP WITH TIME ZONE
        `)

        // Backfill from `created` so existing rows behave as "valid since
        // creation, currently true, learned at insert time." Done in one
        // statement to keep the migration cheap on large tables.
        await queryRunner.query(`
            UPDATE "clawdbot_memory_item"
            SET "validFrom" = COALESCE("validFrom", "created"),
                "learnedAt" = COALESCE("learnedAt", "created")
            WHERE "validFrom" IS NULL OR "learnedAt" IS NULL
        `)

        // Make non-nullable after backfill — every memory MUST have these.
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ALTER COLUMN "validFrom" SET NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ALTER COLUMN "learnedAt" SET NOT NULL
        `)

        // Index supporting the "what was true at time T" query. Partial
        // index on currently-valid rows (validTo IS NULL) is the hot path
        // for non-time-travel queries; full index covers historical lookups.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_validity"
            ON "clawdbot_memory_item" ("platformId", "validFrom", "validTo")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_learned_at"
            ON "clawdbot_memory_item" ("platformId", "learnedAt")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_learned_at"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_validity"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "learnedAt"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "validTo"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "validFrom"`)
    }
}
