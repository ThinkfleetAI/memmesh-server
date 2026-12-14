import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddBoardTaskExecution1870000000000 implements MigrationInterface {
    name = 'AddBoardTaskExecution1870000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "executionStatus" VARCHAR(20) DEFAULT 'idle' NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "executionSessionId" VARCHAR(255) NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "executionStartedAt" TIMESTAMP WITH TIME ZONE NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "executionCompletedAt" TIMESTAMP WITH TIME ZONE NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "executionError" TEXT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "crew_project_task"
            ADD COLUMN IF NOT EXISTS "executionAttempts" INTEGER DEFAULT 0 NOT NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "project_board_column"
            ADD COLUMN IF NOT EXISTS "flowHooks" JSONB NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_task_execution_status"
            ON "crew_project_task" ("executionStatus")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_task_execution_status"`)
        await queryRunner.query(`ALTER TABLE "project_board_column" DROP COLUMN IF EXISTS "flowHooks"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "executionAttempts"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "executionError"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "executionCompletedAt"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "executionStartedAt"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "executionSessionId"`)
        await queryRunner.query(`ALTER TABLE "crew_project_task" DROP COLUMN IF EXISTS "executionStatus"`)
    }
}
