import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Stage-gated kanban additions.
 *
 * Org-project boards now treat each column as a workstation owned by a
 * specific position. Tasks transition between columns only when the
 * receiving column's owner agent verifies the task's deliverables match
 * the column's acceptance criteria. This migration adds the storage for
 * that model + the daily-ops vs goal-driven board kind discriminator.
 *
 * - org_project.kind: discriminates DAILY_OPS / GOAL_DRIVEN / CUSTOM so
 *   the autonomous loop can decide which boards to refill on its own.
 * - org_project_column.ownerPositionId: position whose persona owns this
 *   stage. The validator looks up its agent and asks it to verify work.
 * - org_project_column.acceptanceCriteria: free-text definition-of-done.
 * - org_project_column.expectedDeliverables: JSON array of artifact slots
 *   the agent must fill to advance. Stored as text for SQLite compat.
 * - org_project_column.externalStatusMapping: per-column mappings to
 *   external workflow statuses (Jira state IDs, GitHub PR states, etc.).
 * - org_project_task.deliverables: JSON object of submitted artifacts,
 *   keyed by ColumnDeliverable.key. Validator reads this to gate moves.
 * - org_project_task.rejectionReason: human-readable reason from the most
 *   recent failed transition. Cleared on the next accepted move.
 * - org_project_task.lastTransitionAt: stamp of the last accepted move,
 *   used for SLA / activity-feed audit.
 *
 * All new columns are nullable / default-empty so the migration is safe
 * to run on existing data — pre-existing boards behave as before until
 * an owner is assigned.
 */
export class AddStageGatedKanban2110000000000 implements MigrationInterface {
    name = 'AddStageGatedKanban2110000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "org_project"
            ADD COLUMN IF NOT EXISTS "kind" character varying(32) NOT NULL DEFAULT 'custom'
        `)

        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD COLUMN IF NOT EXISTS "ownerPositionId" character varying(21)
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD COLUMN IF NOT EXISTS "acceptanceCriteria" text
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD COLUMN IF NOT EXISTS "expectedDeliverables" text NOT NULL DEFAULT '[]'
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD COLUMN IF NOT EXISTS "externalStatusMapping" text NOT NULL DEFAULT '[]'
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD CONSTRAINT "fk_org_project_column_owner"
            FOREIGN KEY ("ownerPositionId") REFERENCES "org_position"("id") ON DELETE SET NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_org_project_column_owner"
            ON "org_project_column" ("ownerPositionId")
        `)

        await queryRunner.query(`
            ALTER TABLE "org_project_task"
            ADD COLUMN IF NOT EXISTS "deliverables" text NOT NULL DEFAULT '{}'
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_task"
            ADD COLUMN IF NOT EXISTS "rejectionReason" text
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_task"
            ADD COLUMN IF NOT EXISTS "lastTransitionAt" TIMESTAMP WITH TIME ZONE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "org_project_task" DROP COLUMN IF EXISTS "lastTransitionAt"`)
        await queryRunner.query(`ALTER TABLE "org_project_task" DROP COLUMN IF EXISTS "rejectionReason"`)
        await queryRunner.query(`ALTER TABLE "org_project_task" DROP COLUMN IF EXISTS "deliverables"`)

        await queryRunner.query(`DROP INDEX IF EXISTS "idx_org_project_column_owner"`)
        await queryRunner.query(`ALTER TABLE "org_project_column" DROP CONSTRAINT IF EXISTS "fk_org_project_column_owner"`)
        await queryRunner.query(`ALTER TABLE "org_project_column" DROP COLUMN IF EXISTS "externalStatusMapping"`)
        await queryRunner.query(`ALTER TABLE "org_project_column" DROP COLUMN IF EXISTS "expectedDeliverables"`)
        await queryRunner.query(`ALTER TABLE "org_project_column" DROP COLUMN IF EXISTS "acceptanceCriteria"`)
        await queryRunner.query(`ALTER TABLE "org_project_column" DROP COLUMN IF EXISTS "ownerPositionId"`)

        await queryRunner.query(`ALTER TABLE "org_project" DROP COLUMN IF EXISTS "kind"`)
    }
}
