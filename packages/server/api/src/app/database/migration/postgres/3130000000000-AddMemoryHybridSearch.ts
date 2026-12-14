import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Adds a generated `tsvector` column over `clawdbot_memory_item.content`
 * plus a GIN index, enabling BM25-style keyword ranking via `ts_rank_cd`
 * alongside the existing pgvector cosine search. The column is
 * `GENERATED ALWAYS AS ... STORED` so the index stays coherent without any
 * application-side bookkeeping on insert / update.
 *
 * PATENT NOTE: Combined with the hierarchical scoping introduced in
 * 1977000000000-AddHierarchicalAgentMemory and the bi-temporal columns in
 * 2460000000000-AddMemoryBitemporalColumns, this enables scope-adaptive
 * hybrid retrieval (vector + keyword blend, weighted by scope depth) — a
 * candidate continuation claim on top of the existing memory architecture.
 *
 * SQLite intentionally not addressed in this migration: SQLite is dev-only,
 * tsvector is Postgres-specific, and the service falls back to the existing
 * in-memory ranking path when running on SQLite.
 */
export class AddMemoryHybridSearch3130000000000 implements MigrationInterface {
    name = 'AddMemoryHybridSearch3130000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "contentTsv" tsvector
                GENERATED ALWAYS AS (to_tsvector('english', coalesce("content", ''))) STORED
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_content_tsv"
            ON "clawdbot_memory_item" USING GIN ("contentTsv")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_content_tsv"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "contentTsv"`)
    }
}
