import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Stage-gated kanban additions (SQLite). See the postgres migration of the
 * same name for the full context. SQLite ALTER TABLE only supports
 * ADD COLUMN, not ADD CONSTRAINT, so the FK on ownerPositionId is
 * documentary only — referential integrity is enforced at the service
 * layer for SQLite.
 */
export class AddStageGatedKanbanSqlite2110000000000 implements MigrationInterface {
    name = 'AddStageGatedKanbanSqlite2110000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "org_project"
            ADD COLUMN "kind" varchar(32) NOT NULL DEFAULT 'custom'
        `)

        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD COLUMN "ownerPositionId" varchar(21)
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD COLUMN "acceptanceCriteria" text
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD COLUMN "expectedDeliverables" text NOT NULL DEFAULT '[]'
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_column"
            ADD COLUMN "externalStatusMapping" text NOT NULL DEFAULT '[]'
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_org_project_column_owner"
            ON "org_project_column" ("ownerPositionId")
        `)

        await queryRunner.query(`
            ALTER TABLE "org_project_task"
            ADD COLUMN "deliverables" text NOT NULL DEFAULT '{}'
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_task"
            ADD COLUMN "rejectionReason" text
        `)
        await queryRunner.query(`
            ALTER TABLE "org_project_task"
            ADD COLUMN "lastTransitionAt" datetime
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // SQLite ALTER TABLE doesn't support DROP COLUMN before 3.35,
        // and dropping defaults is messy. The down migration is best
        // effort — for SQLite the recommended path is to recreate the
        // db rather than rolling back.
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_org_project_column_owner"`)
    }
}
