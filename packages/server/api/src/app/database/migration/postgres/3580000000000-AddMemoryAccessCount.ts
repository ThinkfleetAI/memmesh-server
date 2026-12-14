import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Memory strength via access reinforcement (neuro-symbolic — Hebbian).
 *
 * Adds `accessCount` to clawdbot_memory_item. The retrieval surfaces
 * (search / list / prompt assembly) already bump `lastAccessedAt` on
 * recall; this column is incremented in the same UPDATE so that
 * frequently-recalled memories accumulate a strength signal.
 *
 * The unified scorer folds a saturating reinforcement term derived from
 * accessCount into the rank — realizing "used memories strengthen."
 *
 * NOT NULL DEFAULT 0 so existing rows backfill to zero with no rewrite
 * of historical access patterns (we only have the count going forward).
 */
export class AddMemoryAccessCount3580000000000 implements MigrationInterface {
    name = 'AddMemoryAccessCount3580000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
              ADD COLUMN IF NOT EXISTS "accessCount" integer NOT NULL DEFAULT 0
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
              DROP COLUMN IF EXISTS "accessCount"
        `)
    }
}
