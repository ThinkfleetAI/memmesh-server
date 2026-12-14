import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Make human feedback on a memory actually change what retrieval returns.
 *
 * WHY THIS EXISTS
 *
 * `negativeRatingCount` has been on this table, and incremented on every
 * downvote, since the feedback endpoint shipped. Nothing has ever read it.
 * `addFeedback` bumped the counter, checked it against a threshold of 3, and
 * wrote a log line — the memory kept its status, kept its score, and kept
 * being returned at exactly the same rank. A user could downvote the same
 * wrong memory ten times and retrieval would not move.
 *
 * This adds the other half of the pair so the scorer has something symmetric
 * to read.
 *
 * WHY TWO COUNTERS AND NOT A STORED SCORE
 *
 * A stored `trust` float would freeze the curve at write time: retuning the
 * weights, or changing how sharply a downvote bites, would mean a backfill
 * over every rated row. Counters keep the curve in `computeTrust`, where it is
 * one constant and a unit test.
 *
 * WHY DEFAULT 0 IS SAFE FOR EXISTING ROWS
 *
 * `computeTrust(0, 0)` is 0.5, and the scorer maps 0.5 to a multiplier of
 * exactly 1.0. Every pre-existing row — and every row in every benchmark
 * corpus, none of which carry feedback — scores byte-identically to before.
 * The term only engages where a human actually rated something, which is what
 * makes it safe to enable by default rather than behind a measurement flag.
 */
export class AddMemoryFeedbackTrust4450000000000 implements MigrationInterface {
    name = 'AddMemoryFeedbackTrust4450000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "positiveRatingCount" integer NOT NULL DEFAULT 0
        `)

        // Backfill from the feedback ledger rather than starting everyone at
        // zero. The ratings are already stored per-row in
        // agent_memory_feedback; only the aggregate on the item was missing,
        // and positive ratings recorded before this migration are real signal
        // we would otherwise discard.
        //
        // The negative counter is deliberately NOT recomputed here. It has
        // been maintained incrementally all along, and a recount would fight
        // with any row an operator has already adjusted by hand.
        //
        // Guarded on the table existing: a deployment that has never served
        // the feedback endpoint has no ledger to read, and a migration must
        // not fail on that.
        const hasLedger = await queryRunner.hasTable('agent_memory_feedback')
        if (hasLedger) {
            await queryRunner.query(`
                UPDATE "clawdbot_memory_item" m
                   SET "positiveRatingCount" = f.cnt
                  FROM (
                        SELECT "memoryId", COUNT(*)::int AS cnt
                          FROM "agent_memory_feedback"
                         WHERE "rating" = 'positive'
                         GROUP BY "memoryId"
                       ) f
                 WHERE m."id" = f."memoryId"
            `)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            DROP COLUMN IF EXISTS "positiveRatingCount"
        `)
    }
}
