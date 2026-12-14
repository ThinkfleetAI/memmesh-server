import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * The Rust memory-retrieve engine reads `clawdbot_memory_item.importance`
 * as `FLOAT4`/f32 (continuous score; mining writes values like 5.0, 7.0).
 * TypeORM declared the column as `Number` which lands as INT4, so every
 * read from Rust (e.g. buildContext) crashed with:
 *
 *   "error occurred while decoding column importance: mismatched types;
 *    Rust type f32 (as SQL type FLOAT4) is not compatible with SQL type INT4"
 *
 * Convert in place — Postgres widens int → real losslessly for existing
 * rows. TypeORM's JS Number reads/writes coerce both ways, so the change
 * is transparent to the TS side. Entity declaration is updated alongside.
 */
export class AlterMemoryItemImportanceToReal3510000000000 implements MigrationInterface {
    name = 'AlterMemoryItemImportanceToReal3510000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
              ALTER COLUMN "importance" TYPE real USING "importance"::real
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
              ALTER COLUMN "importance" SET DEFAULT 5.0
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
              ALTER COLUMN "importance" SET DEFAULT 5
        `)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
              ALTER COLUMN "importance" TYPE integer USING round("importance")::integer
        `)
    }
}
