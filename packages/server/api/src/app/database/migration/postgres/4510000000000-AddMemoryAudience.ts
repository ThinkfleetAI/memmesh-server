import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Row-level read access for memories.
 *
 * # Why a column rather than a join table
 *
 * The alternative is a row per (memory, principal) grant. That has to be
 * rewritten every time somebody joins or leaves a team, and it puts a join on
 * the hot retrieval path — which already fans out across several additive arms,
 * each of which would need the same join applied identically or the control
 * leaks through whichever arm forgot.
 *
 * A `text[]` on the row is read in the same pass as the row, filters with the
 * array-overlap operator the dependency-key predicate already uses, and rides
 * the same GIN index strategy. Membership churn moves to whatever resolves a
 * principal's audience ids, which is a function rather than a table rewrite.
 *
 * # Why NULL is the default, and why that matters
 *
 * Every existing row gets NULL, which the predicate treats as unrestricted.
 * So this migration cannot change what any current caller can read: it is
 * purely additive, and access narrows only for rows somebody deliberately tags.
 *
 * The opposite default — restricted unless tagged — would be safer in the
 * abstract and would have made every memory in every deployment unreadable on
 * deploy. A control that takes the product down is not a control anybody keeps
 * switched on.
 *
 * # Why the index is partial
 *
 * `WHERE "audience" IS NOT NULL` keeps the index to the rows that are actually
 * restricted, which is expected to be a small minority. The common query is
 * `audience IS NULL OR audience && $1`, and the planner satisfies the NULL half
 * from the table; indexing every NULL would be a large index whose entries are
 * never the selective part of any query.
 */
export class AddMemoryAudience4510000000000 implements MigrationInterface {
    name = 'AddMemoryAudience4510000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "audience" text[]
        `)
        // CONCURRENTLY is deliberately NOT used: it cannot run inside the
        // transaction TypeORM wraps a migration in, and this index is over a
        // small partial set on a table whose write path is not latency-critical
        // during a deploy window. A full-table index here would need the
        // concurrent build and the out-of-transaction handling that goes with it.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_audience"
            ON "clawdbot_memory_item" USING GIN ("audience")
            WHERE "audience" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_memory_item_audience"')
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "audience"
        `)
    }
}
