import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Retire memories that nobody has used, without ever destroying one.
 *
 * WHY WE NEED A LIFECYCLE AT ALL
 *
 * Every memory in the corpus is paid for on every search — it is embedded, it
 * is a candidate the reranker may have to score, and it is a row competing for
 * a slot on a page the customer pays tokens for. A corpus only ever grows, so
 * that cost only ever rises, and nothing in the system has ever removed
 * anything. We already CLASSIFY memories as stale (the steward queue reports
 * `stale` for confirmed rows older than 180 days that have not been recalled in
 * 90) but the classification has no consequence: the row is listed in a review
 * queue and then retrieved at full price forever.
 *
 * WHY A COLUMN AND NOT A NEW MemoryStatus VALUE
 *
 * The obvious move is `MemoryStatus.ARCHIVED`, and it is wrong twice.
 *
 * First, archival is ORTHOGONAL to confirmation. A memory can be confirmed and
 * archived; collapsing both into one enum destroys the fact that it was
 * confirmed, so restoring it later cannot put it back the way it was.
 *
 * Second, `MemoryStatus` crosses a boundary. `statusToProto` maps it onto the
 * engine's proto enum and falls through to `STATUS_CONFIRMED` on anything it
 * does not recognise — so a new value would make an archived memory arrive at
 * the engine as CONFIRMED, silently, with no compile error anywhere. The same
 * enum is also consumed by the UI and the SDKs.
 *
 * A nullable timestamp is additive on every one of those surfaces, and it
 * carries strictly more information: WHEN it was archived, not just that it
 * was.
 *
 * WHY PINNING IS PART OF THE SAME MIGRATION
 *
 * A sweep that can retire anything is not safe to run. Pinning is the escape
 * hatch that makes it safe, and shipping the two apart means a window where the
 * sweep exists and the exemption does not. Pin blocks automation only — a human
 * can still archive a pinned memory by hand.
 *
 * NOTHING HERE DELETES. Archiving sets a timestamp and retrieval skips the row;
 * restoring clears it. The worst outcome of a mis-tuned sweep is a memory that
 * stops being retrieved until somebody restores it, which is recoverable. A
 * delete is not, and a corpus is exactly the kind of thing an operator only
 * discovers they needed after it is gone.
 */
export class AddMemoryArchival4460000000000 implements MigrationInterface {
    name = 'AddMemoryArchival4460000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "archivedAt" timestamp with time zone
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "pinned" boolean NOT NULL DEFAULT false
        `)

        // PARTIAL index on the active set.
        //
        // Every retrieval arm gains `AND "archivedAt" IS NULL`, so this
        // predicate is now on the hot path of every search. A partial index
        // indexes only the rows that can actually be returned, which keeps it
        // small as the archived tail grows — and the archived tail is the part
        // expected to grow without bound.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_active"
            ON "clawdbot_memory_item" ("platformId", "projectId")
            WHERE "archivedAt" IS NULL
        `)

        // Index for the sweep itself: it scans by last-use across a whole
        // platform, which is the one query shape that reads the archived
        // column as a filter rather than as a predicate on the hot path.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_archive_sweep"
            ON "clawdbot_memory_item" ("platformId", "lastAccessedAt")
            WHERE "archivedAt" IS NULL AND "pinned" = false
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_memory_item_archive_sweep"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_memory_item_active"')
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "pinned"
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "archivedAt"
        `)
    }
}
