import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddHierarchicalAgentMemory1977000000000 implements MigrationInterface {
    name = 'AddHierarchicalAgentMemory1977000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ─── Extend clawdbot_memory_item with hierarchical columns ───

        // Add platformId (required — backfill from project's platformId)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "platformId" varchar(21)
        `)

        // Backfill platformId from project table
        await queryRunner.query(`
            UPDATE "clawdbot_memory_item" m
            SET "platformId" = p."platformId"
            FROM "project" p
            WHERE m."projectId" = p."id"
              AND m."platformId" IS NULL
        `)

        // Make projectId nullable (platform-level memories have no project)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ALTER COLUMN "projectId" DROP NOT NULL
        `)

        // Add scope column
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "scope" varchar NOT NULL DEFAULT 'project'
        `)

        // Add status column
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "status" varchar NOT NULL DEFAULT 'confirmed'
        `)

        // Add confidence column
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "confidence" real NOT NULL DEFAULT 1.0
        `)

        // Add impact column
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "impact" varchar
        `)

        // Add supersededById (self-referencing FK)
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "supersededById" varchar(21)
        `)

        // Add confirmedByUserId
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "confirmedByUserId" varchar(21)
        `)

        // Add confirmedAt
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP WITH TIME ZONE
        `)

        // Add negative rating count for auto-flagging
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ADD COLUMN IF NOT EXISTS "negativeRatingCount" integer NOT NULL DEFAULT 0
        `)

        // Make platformId NOT NULL after backfill
        // (only if there are no remaining nulls)
        const nullCount = await queryRunner.query(`
            SELECT COUNT(*) as cnt FROM "clawdbot_memory_item" WHERE "platformId" IS NULL
        `)
        if (parseInt(nullCount[0]?.cnt ?? '0', 10) === 0) {
            await queryRunner.query(`
                ALTER TABLE "clawdbot_memory_item"
                ALTER COLUMN "platformId" SET NOT NULL
            `)
        }

        // New indices for hierarchical queries
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_platform_id"
            ON "clawdbot_memory_item" ("platformId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_scope_status"
            ON "clawdbot_memory_item" ("platformId", "scope", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_item_platform_scope"
            ON "clawdbot_memory_item" ("platformId", "projectId", "scope")
        `)

        // ─── Create agent_memory_feedback table ──────────────────────

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "agent_memory_feedback" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "memoryId" varchar(21) NOT NULL,
                "responseId" varchar,
                "rating" varchar NOT NULL,
                "comment" text,
                "createdByUserId" varchar(21) NOT NULL,
                CONSTRAINT "fk_memory_feedback_memory_id"
                    FOREIGN KEY ("memoryId")
                    REFERENCES "clawdbot_memory_item"("id")
                    ON DELETE CASCADE
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_feedback_memory_id"
            ON "agent_memory_feedback" ("memoryId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_feedback_user_id"
            ON "agent_memory_feedback" ("createdByUserId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Drop feedback table
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_feedback_user_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_feedback_memory_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "agent_memory_feedback"`)

        // Drop new indices
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_platform_scope"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_scope_status"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_item_platform_id"`)

        // Remove new columns (reverse order)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "negativeRatingCount"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "confirmedAt"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "confirmedByUserId"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "supersededById"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "impact"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "confidence"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "status"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "scope"`)
        await queryRunner.query(`ALTER TABLE "clawdbot_memory_item" DROP COLUMN IF EXISTS "platformId"`)

        // Restore projectId NOT NULL
        await queryRunner.query(`
            ALTER TABLE "clawdbot_memory_item"
            ALTER COLUMN "projectId" SET NOT NULL
        `)
    }
}
