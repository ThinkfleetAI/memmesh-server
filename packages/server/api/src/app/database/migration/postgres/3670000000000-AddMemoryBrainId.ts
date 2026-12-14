import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Divide a published brain's content from ordinary working memory (§ Memory-vs-
 * Brains UI split).
 *
 * `clawdbot_memory_item.brainId`: null = ordinary project memory; set = the
 * item belongs to that brain. Additive + nullable — no behaviour change until
 * items are tagged.
 *
 * Backfill: under today's project=brain model, a project's memory IS its brain's
 * content, so for every project with EXACTLY ONE brain we tag all its items with
 * that brain's id. Projects with 0 brains (working memory) or >1 brain
 * (ambiguous) are left null and can be tagged explicitly later.
 */
export class AddMemoryBrainId3670000000000 implements MigrationInterface {
    name = 'AddMemoryBrainId3670000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "clawdbot_memory_item" ADD COLUMN "brainId" varchar(21)
    `)
        await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_memory_item_brain_id"
        ON "clawdbot_memory_item" ("brainId")
    `)
        // Backfill project=single-brain content.
        await queryRunner.query(`
      UPDATE "clawdbot_memory_item" mi
        SET "brainId" = sb."brainId"
      FROM (
        SELECT "projectId", MIN("id") AS "brainId"
        FROM "brain"
        GROUP BY "projectId"
        HAVING COUNT(*) = 1
      ) sb
      WHERE mi."projectId" = sb."projectId"
        AND mi."brainId" IS NULL
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_brain_id"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "brainId"`)
    }
}
