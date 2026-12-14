import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Create the `memory_extraction_ledger` table.
 *
 * The Rust engine (memory-retrieve) guards its two LLM extraction passes
 * (conversational memory + graph enrichment) with a content-hash ledger so that
 * re-observing identical content skips the LLM call entirely — see the engine's
 * `extraction_ledger.rs` and its own postgres migration `0011_extraction_ledger`.
 *
 * Why it's created HERE (and not by the engine): the engine's `main.rs` connects
 * to Postgres but never calls `migrate()` — the shared schema (`clawdbot_memory_item`
 * etc.) is owned by THESE TypeORM migrations, and the engine's sqlx migrations
 * only run in its tests. So the ledger table was never created against this DB.
 * Every extraction failed its seen-probe with
 *   relation "memory_extraction_ledger" does not exist (42P01)
 * → FAILED OPEN → re-extracted everything on every write → uncapped
 * LiteLLM/Anthropic spend with zero dedup, even though the #118 guard is in the
 * engine binary.
 *
 * We deliberately do NOT switch the engine to migrate-on-boot instead: its
 * migration `0003` drops the (assumed-empty) `embedding` column, which is
 * POPULATED here, so a first-ever engine sqlx run would be destructive. Creating
 * this one small table via the migration path that already runs in prod is the
 * safe fix. Schema matches the engine's `0011` DDL and the queries in
 * `storage/src/postgres.rs` (unquoted lowercase `ledger_key` / `created_at`).
 */
export class CreateMemoryExtractionLedger4320000000000 implements MigrationInterface {
    name = 'CreateMemoryExtractionLedger4320000000000'

    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE IF NOT EXISTS memory_extraction_ledger (
                ledger_key  TEXT PRIMARY KEY,
                created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )`,
        )
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `DROP TABLE IF EXISTS memory_extraction_ledger`,
        )
    }
}
