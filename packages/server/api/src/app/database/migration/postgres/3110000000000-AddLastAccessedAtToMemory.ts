import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds `lastAccessedAt` to memory items and the supporting index.
 *
 * The recency component of the unified retrieval scorer currently uses
 * `learnedAt` as a proxy for "how relevant is this memory right now."
 * That conflates "the agent learned this recently" with "the agent
 * actually uses this." Introducing `lastAccessedAt` separates the two:
 * search/list/getTopMemoriesForPrompt bump it on every read, so a
 * frequently-recalled memory stays "recent" even if it was learned
 * months ago.
 *
 * Backfill: set `lastAccessedAt = learnedAt` so existing memories
 * don't suddenly appear "stale" the moment this migration runs.
 */
export class AddLastAccessedAtToMemory3110000000000 implements MigrationInterface {
    name = 'AddLastAccessedAtToMemory3110000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "lastAccessedAt" TIMESTAMP WITH TIME ZONE
        `)
        await queryRunner.query(`
            UPDATE "clawdbot_memory_item"
            SET "lastAccessedAt" = COALESCE("lastAccessedAt", "learnedAt", "created")
            WHERE "lastAccessedAt" IS NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ALTER COLUMN "lastAccessedAt" SET NOT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_last_accessed"
            ON "clawdbot_memory_item" ("platformId", "lastAccessedAt")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_last_accessed"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "lastAccessedAt"`)
    }
}
