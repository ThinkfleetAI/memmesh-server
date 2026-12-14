import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Bi-temporal transaction-time retirement for KG edges. `expiredAt` NULL =
 * current; non-null = the graph RETIRED this edge because a newer edge
 * contradicted it — distinct from `validTo` (when the fact stopped being TRUE
 * in the world). Mirrors the engine migration `0016_edge_expired_at` so the
 * engine's INSERTs (which now bind "expiredAt") resolve against the SaaS-owned
 * live schema. Additive + nullable — no behaviour change until the
 * MEMORY_EDGE_BITEMPORAL write path stamps rows.
 */
export class AddEdgeExpiredAt4360000000000 implements MigrationInterface {
    name = 'AddEdgeExpiredAt4360000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "memory_edge"
            ADD COLUMN IF NOT EXISTS "expiredAt" timestamp with time zone
        `)
        // The "current graph" read filters expiredAt IS NULL on a per-subject
        // candidate fetch; a partial index keeps that hot path fast.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_edge_current"
              ON "memory_edge" ("projectId", "subjectId")
              WHERE "expiredAt" IS NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_edge_current"`)
        await queryRunner.query(`ALTER TABLE "memory_edge" DROP COLUMN IF EXISTS "expiredAt"`)
    }
}
