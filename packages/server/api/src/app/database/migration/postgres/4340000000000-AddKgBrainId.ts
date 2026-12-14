import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Per-brain knowledge-graph isolation (Tier 2 of brain isolation). Adds
 * `brainId` to `memory_entity` and `memory_edge`, mirroring
 * 3670000000000-AddMemoryBrainId on `clawdbot_memory_item`.
 *
 * Additive + nullable — no behaviour change until rows are tagged AND reads opt
 * into brainId scoping. Backfill tags rows for projects with EXACTLY ONE brain
 * (today's project=brain reality); ambiguous (>1 brain) or brain-less projects
 * are left null and tagged explicitly later.
 *
 * NOTE: the engine's extract_and_wire path writes ENTITY rows untagged (the
 * gRPC proto carries no brainId), so strict brainId read-scoping must NOT be
 * enforced on entities until the engine tags them (see docs/specs/
 * brain-studio-ia.md and the brain-isolation notes). This migration is the safe
 * foundation; write-tagging + read-scoping land as follow-ups.
 */
export class AddKgBrainId4340000000000 implements MigrationInterface {
    name = 'AddKgBrainId4340000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        for (const table of ['memory_entity', 'memory_edge']) {
            await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN "brainId" varchar(21)`)
            await queryRunner.query(`
                CREATE INDEX IF NOT EXISTS "idx_${table}_brain_id" ON "${table}" ("brainId")
            `)
            // Backfill project=single-brain content, joined on projectId.
            await queryRunner.query(`
                UPDATE "${table}" t
                    SET "brainId" = sb."brainId"
                FROM (
                    SELECT "projectId", MIN("id") AS "brainId"
                    FROM "brain"
                    GROUP BY "projectId"
                    HAVING COUNT(*) = 1
                ) sb
                WHERE t."projectId" = sb."projectId"
                    AND t."brainId" IS NULL
            `)
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        for (const table of ['memory_edge', 'memory_entity']) {
            await queryRunner.query(`DROP INDEX IF EXISTS "idx_${table}_brain_id"`)
            await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "brainId"`)
        }
    }
}
