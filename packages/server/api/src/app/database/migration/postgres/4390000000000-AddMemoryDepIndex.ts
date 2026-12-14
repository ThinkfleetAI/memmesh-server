import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Open-vocabulary dependency keys on the memory item, for structured retrieval.
 *
 * WHY NOT USE THE EXISTING KG
 *
 * `memory_edge` already stores (subject, predicate, object). But the deployed
 * GLiNER2 relation head emits a FIXED nine-label schema and force-fits anything
 * outside it (`owns` -> `created`, invented `participated_in`, self-loops like
 * `family_of(Tilly, Tilly)`). With nine predicates only 11.1% of predicate keys
 * select <=30 memories — median 142, max 1459 — so the graph cannot narrow a
 * candidate set, and using it as a retrieval boost measured monotonically
 * HARMFUL (all@1 27.6% -> 14.3% as its weight rose).
 *
 * A dependency parse has no label list: the verb IS the predicate. On the same
 * corpus that is 599 predicates instead of 9, and 92.2% of predicate keys select
 * <=30 memories. Re-running the identical boost on those edges reversed the
 * sign, paired McNemar over 1,961 questions:
 *
 *     all@1  +69   p = 1.2e-09
 *     all@5  +57   p = 3.5e-11
 *     all@10 +42   p = 1.6e-08
 *
 * These columns are DERIVED and rebuildable from `content`, so they are
 * additive and nullable: nothing breaks if the parse sidecar is unavailable, and
 * a better parser later is a backfill rather than a migration.
 *
 * WHY text[] AND GIN RATHER THAN A JOIN TABLE
 *
 * The read path needs "does this memory share a key with the query", which is
 * one `&&` overlap against a GIN index. A join table would make the same
 * question a join per candidate on the hot search path. Keys are stored
 * pre-joined ("subject|predicate") because structure that must be unpacked at
 * query time cannot be indexed.
 */
export class AddMemoryDepIndex4390000000000 implements MigrationInterface {
    name = 'AddMemoryDepIndex4390000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "depSp" text[],
            ADD COLUMN IF NOT EXISTS "depPo" text[],
            ADD COLUMN IF NOT EXISTS "depPredicates" text[],
            ADD COLUMN IF NOT EXISTS "depNouns" text[],
            ADD COLUMN IF NOT EXISTS "kgTerms" text[]
        `)

        // Four separate GIN indexes rather than one composite: the boost scores
        // each key class with a DIFFERENT weight (object matches are the
        // selective ones at a median of 1-2 memories; a bare predicate match is
        // weaker), so they are queried independently and a composite index
        // could not serve them.
        //
        // CONCURRENTLY is deliberately NOT used: TypeORM runs migrations inside
        // a transaction and CREATE INDEX CONCURRENTLY cannot run in one. The
        // columns are new and empty at this point, so the build is instant; the
        // backfill that populates them comes afterwards.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_dep_sp"
            ON "clawdbot_memory_item" USING GIN ("depSp")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_dep_po"
            ON "clawdbot_memory_item" USING GIN ("depPo")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_dep_pred"
            ON "clawdbot_memory_item" USING GIN ("depPredicates")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_dep_nouns"
            ON "clawdbot_memory_item" USING GIN ("depNouns")
        `)

        // GLiNER's entity strings are kept SEPARATE from spaCy's nouns rather
        // than merged, because the two were measured to contribute differently
        // and the split is what lets us keep tuning them apart:
        //
        //   GLiNER terms alone       81.6% gold retained
        //   GLiNER OR spaCy nouns    85.1%   <- best blocker measured
        //   spaCy nouns alone        (median 491 memories, 95.2% at 12x corpus
        //                             compression, but a much wider net)
        //
        // 33.4% of GLiNER's vocabulary (614 terms) never appears in spaCy's
        // noun output at all — dates, adjectives, gerunds that a POS filter
        // drops — so this column is genuinely additive, not a duplicate.
        //
        // Deliberately NOT stored: GLiNER's entity TYPES. Type-matched
        // filtering measured 28.7% against a 30.0% untyped baseline, i.e.
        // slightly worse. The merge pays through reach, not through typing.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_kg_terms"
            ON "clawdbot_memory_item" USING GIN ("kgTerms")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_memory_item_kg_terms"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_memory_item_dep_nouns"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_memory_item_dep_pred"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_memory_item_dep_po"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_memory_item_dep_sp"')
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            DROP COLUMN IF EXISTS "kgTerms",
            DROP COLUMN IF EXISTS "depNouns",
            DROP COLUMN IF EXISTS "depPredicates",
            DROP COLUMN IF EXISTS "depPo",
            DROP COLUMN IF EXISTS "depSp"
        `)
    }
}
